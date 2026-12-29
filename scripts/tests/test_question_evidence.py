import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

import pymupdf


SPEC = importlib.util.spec_from_file_location("question_matcher", Path(__file__).resolve().parents[1] / "soru-konu-esle.py")
MATCHER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MATCHER)
QUOTE = "A shared classroom supports learning with suitable adaptations."
EXPLANATION = "Students remain with their peers and receive adjustments suited to their individual needs."


class AdaptiveEvidenceTest(unittest.TestCase):
    def test_short_questions_reach_forty_and_long_source_shrinks(self):
        m = MATCHER.evidence_question_batches
        a = [{"id":str(i),"text":"kısa soru"} for i in range(53)]
        self.assertEqual([len(x) for x in m(a,{"1":"kaynak"},lambda x:x)],[40,13])
        b=[{"id":str(i),"text":"ş"*3000} for i in range(29)]
        chunks=m(b,{"pages":{"1":"ç"*22000}},lambda x:x)
        self.assertEqual(sum(chunks,[]),b)
        self.assertLess(max(map(len,chunks)),20)
        with self.assertRaisesRegex(ValueError,"Tek soru"):
            m([{"text":"ş"*200}],{"1":"source"},lambda x:x,context_bytes=4200)


class PageWindowTest(unittest.TestCase):
    def test_oversized_units_are_partitioned_without_clipping_pages(self):
        pages = {3:"a"*24,4:"b"*18,5:"c"*17,6:"d"*32,7:"e"*31}
        windows = MATCHER.evidence_page_windows(pages,3,7,max_chars=45)
        self.assertEqual([list(w) for w in windows],[[3,4],[4,5],[6],[7]])
        self.assertTrue(all(sum(map(len,w.values()))<=45 for w in windows))
        self.assertEqual({k:v for w in windows for k,v in w.items()},pages)
        with self.assertRaisesRegex(ValueError,"Tek fiziksel"):
            MATCHER.evidence_page_windows({5:"x"*46},5,5,max_chars=45)


class StructuredProviderTest(unittest.TestCase):
    def test_schema_body_and_exact_enum(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        fields = {"karar":{"type":"string","enum":["aday","bekle","cevap-celisiyor"]}}
        with patch.object(MATCHER.subprocess, "run", return_value=SimpleNamespace(
            stdout='{"results":[{"karar":"aday"}]}',stderr="",returncode=0)) as run:
            self.assertEqual(json.loads(MATCHER.gemini("input", response_fields=fields)), [{"karar":"aday"}])
        command=run.call_args.args[0]
        schema=json.loads(command[command.index("--body")+1])["response_format"]["schema"]
        self.assertEqual(schema["properties"]["results"]["items"]["properties"], fields)
        self.assertIn("--stream=false",command)

    def test_cli_machine_interaction_body(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        payload=json.dumps({"results":[{"karar":"bekle"}]})
        stdout=json.dumps({"object":"interaction","steps":[{"type":"model_output","content":[{"type":"text","text":payload}]}]})
        with patch.object(MATCHER.subprocess,"run",return_value=SimpleNamespace(stdout=stdout,stderr="",returncode=0)) as run:
            self.assertEqual(json.loads(MATCHER.gemini("input",response_fields={"karar":{"type":"string"}})),[{"karar":"bekle"}])
        self.assertIn("--output-format",run.call_args.args[0])

    def test_structured_mode_rejects_unwrapped_array(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        with patch.object(MATCHER.subprocess,"run",return_value=SimpleNamespace(stdout='[{"karar":"aday"}]',stderr="",returncode=0)):
            with self.assertRaises(RuntimeError):
                MATCHER.gemini("input",attempts=1,response_fields={"karar":{"type":"string"}})


class EvidenceQuestionsTest(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory()
        self.addCleanup(fixture.cleanup)
        self.root = Path(fixture.name)
        self.bank = self.root / "data/questions/auzef/fixture.json"
        index = self.root / "data/konular/auzef/fixture.json"
        for p in (self.bank, index):
            p.parent.mkdir(parents=True)
        index.write_text(json.dumps({"uniteler": [{"unite": 6, "baslik": "Unit", "konular": [{"no": "6.1", "baslik": "Scope"}]}]}))
        self.row = {"id": "final", "unitNumber": 6, "section": "6.1", "mufredatDurumu": "konu-tasindi",
                    "oncekiMufredat": {"konu": "7.1"}, "text": "<p>Question?</p>", "correctAnswer": "A"}
        self.other = {"id": "other", "unitNumber": 7, "mufredatDurumu": "eski-mufredat"}
        self.pdf = self.root / "book.pdf"
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((30, 30), QUOTE)
            pdf.save(self.pdf)
        self.review = self.root / "review.json"
        self.entry = {"id": "final", "unite": 6, "konu": "6.1", "baslik": "Scope", "sayfa": 1, "kitapAlintisi": QUOTE,
                      "elleDenetim": "Page checked", "oncekiMufredat": self.row["oncekiMufredat"], "soru": "Question?",
                      "yalnizAciklama": True, "aciklama": EXPLANATION}

    def prepare(self):
        self.bank.write_text(json.dumps([self.row, self.other]))
        sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
        self.review.write_text(json.dumps({"slug": "fixture", "bankSha": sha(self.bank),
            "books": {"sha256": sha(self.pdf)}, "matches": [self.entry]}))
        return self.bank.read_bytes()

    def run_evidence(self, apply=False):
        with contextlib.redirect_stdout(io.StringIO()):
            return MATCHER.revizyon_dosyadan(self.root, self.review, self.pdf, apply)

    def test_dry_run_then_atomic_apply_preserves_mapping_and_other_rows(self):
        original = self.prepare()
        proposed = self.run_evidence()
        self.assertEqual(self.bank.read_bytes(), original)
        self.assertEqual(proposed, [dict(self.row, explanation=EXPLANATION), self.other])
        self.run_evidence(True)
        self.assertEqual(json.loads(self.bank.read_bytes()), proposed)
        with self.assertRaisesRegex(ValueError, "inceleme sürümünden farklı"):
            self.run_evidence(True)

    def test_mapping_and_explanation_can_land_together(self):
        self.row.update(mufredatDurumu="belirsiz", section=None)
        self.entry.pop("yalnizAciklama")
        self.prepare()
        row = self.run_evidence()[0]
        self.assertEqual((row["section"], row["mufredatDurumu"], row["explanation"]), ("6.1", "konu-tasindi", EXPLANATION))

    def test_rejects_mismatched_scope(self):
        self.row["section"] = "6.2"
        original = self.prepare()
        with self.assertRaisesRegex(ValueError, "aynı konuya"):
            self.run_evidence(True)
        self.assertEqual(self.bank.read_bytes(), original)

    def test_rejects_missing_review_heading(self):
        self.entry["baslik"] = None
        original = self.prepare()
        with self.assertRaisesRegex(ValueError, "katalogda yok"):
            self.run_evidence(True)
        self.assertEqual(self.bank.read_bytes(), original)

    def test_rejects_existing_explanation(self):
        self.row["explanation"] = "Already explained"
        original = self.prepare()
        with self.assertRaisesRegex(ValueError, "otomatik yazılamaz"):
            self.run_evidence(True)
        self.assertEqual(self.bank.read_bytes(), original)

    def test_unit_batches_use_only_assigned_book_pages_without_bank_writes(self):
        from types import SimpleNamespace
        raw = self.prepare()
        source = self.root / "index.json"
        source.write_text(json.dumps({"uniteler":[{"no":6,"baslik":"Unit","basliklar":[{"no":"6.1","metin":"Scope"}],"kaynak_sayfalari":[1,1]}]}))
        output = self.root / "review.jsonl"
        phase = []
        def provider(prompt):
            payload = json.loads(prompt.split("\n",1)[1])
            q = payload["sorular"]
            phase.append(payload["kaynak"])
            if isinstance(payload["kaynak"],list):
                return [{"id":r["id"],"unite":6 if r["id"]=="final" else None,"guven":.95} for r in q]
            return [{"id":r["id"],"karar":"aday","konu":"6.1","sayfa":1,"alinti":QUOTE,"aciklama":EXPLANATION} for r in q]
        args=SimpleNamespace(ders="fixture",kitap=self.pdf,indeks=source,kitap_sha256=hashlib.sha256(self.pdf.read_bytes()).hexdigest(),
                             cikti=output,paralel=1,paket=2,kuru=False)
        with contextlib.redirect_stdout(io.StringIO()):
            MATCHER.unit_evidence_candidates(self.root,args,provider)
        self.assertNotIn("pages",phase[0][0])
        self.assertEqual(set(phase[1]["pages"]),{"1"})
        records=[json.loads(line) for line in output.read_text().splitlines()]
        self.assertEqual(records[2]["ids"],["final"])
        self.assertTrue(records[2]["sonuc"][0]["kanit_dogrulandi"])
        self.assertEqual(self.bank.read_bytes(),raw)

        from unittest.mock import patch
        args.unite_adaylarindan = output
        args.cikti = self.root / "resumed.jsonl"
        args.yalniz_unite = 6
        args.en_cok_soru = 1
        phase.clear()
        with contextlib.redirect_stdout(io.StringIO()):
            MATCHER.unit_evidence_candidates(self.root,args,provider)
        self.assertEqual(len(phase), 1)
        self.assertEqual(set(phase[0]["pages"]), {"1"})
        replay = [json.loads(line) for line in args.cikti.read_text().splitlines()]
        self.assertEqual(replay[1], records[1])
        self.assertTrue(replay[2]["sonuc"][0]["kanit_dogrulandi"])
        self.assertEqual(self.bank.read_bytes(),raw)

        # Strictly replay the already verified evidence; no provider call this time.
        args.yalniz_unite = [6]
        args.kanit_adaylarindan = [args.cikti]
        args.cikti = self.root / "evidence-reused.jsonl"
        phase.clear()
        with contextlib.redirect_stdout(io.StringIO()):
            MATCHER.unit_evidence_candidates(self.root,args,provider)
        self.assertEqual(phase, [])
        previously = [json.loads(line) for line in args.cikti.read_text().splitlines()]
        self.assertTrue(previously[2]["yenidenKullanildi"])
        self.assertTrue(previously[2]["sonuc"][0]["kanit_dogrulandi"])
        self.assertEqual(self.bank.read_bytes(),raw)

        def lost_provider(prompt):
            qid="final"
            return [{"id":qid},{"id":qid}]
        args.kanit_adaylarindan=[]
        args.cikti=self.root / "duplicated-provider.jsonl"
        with contextlib.redirect_stdout(io.StringIO()):
            MATCHER.unit_evidence_candidates(self.root,args,lost_provider)
        invalid=[json.loads(line) for line in args.cikti.read_text().splitlines()]
        self.assertEqual(invalid[2]["hata"],"ValueError")
        self.assertEqual(invalid[2]["sonuc"],[])
        self.assertEqual(self.bank.read_bytes(),raw)

        incomplete = self.root / "incomplete.jsonl"
        incomplete.write_text(output.read_text().splitlines()[0] + "\n")
        args.unite_adaylarindan = incomplete
        args.cikti = self.root / "must-not-create.jsonl"
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, "tamamına"):
            MATCHER.unit_evidence_candidates(self.root,args,provider)
        self.assertFalse(args.cikti.exists())

        bad = self.root / "bad-meta.jsonl"
        contents = [dict(x) for x in records]
        contents[0]["bankSha"] = "bad"
        bad.write_text("\n".join(json.dumps(x) for x in contents))
        args.unite_adaylarindan = bad
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, "SHA"):
            MATCHER.unit_evidence_candidates(self.root,args,provider)
        self.assertFalse(args.cikti.exists())

    def routing_retry_fixture(self):
        from types import SimpleNamespace
        ids = ("good", "failed", "unrecorded")
        bank = {qid: dict(self.row, id=qid) for qid in ids}
        self.bank.write_text(json.dumps(list(bank.values())))
        index = self.root / "routing-index.json"
        index.write_text(json.dumps({"uniteler": [{"no": 6, "baslik": "Unit",
            "basliklar": [{"no": "6.1", "metin": "Scope"}], "kaynak_sayfalari": [1, 1]}]}))
        sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
        meta = {"slug": "fixture", "bankSha": sha(self.bank), "books": {"sha256": sha(self.pdf)},
                "indexSha": sha(index)}
        good = {"asama": "unite", "ids": ["good"],
                "sonuc": [{"id": "good", "unite": 6, "guven": .95}], "hata": None}
        failed = {"asama": "unite", "ids": ["failed"], "sonuc": [], "hata": "test-provider-timeout"}
        checkpoint = self.root / "interrupted-routing.jsonl"
        args = SimpleNamespace(ders="fixture", kitap=self.pdf, indeks=index, kitap_sha256=sha(self.pdf),
                               cikti=self.root / "continued-routing.jsonl", paralel=1, paket=2, kuru=False,
                               unite_adaylarindan=checkpoint, kanit_paket_ust=3)
        return args, meta, bank, good, failed

    @staticmethod
    def write_routing_checkpoint(path, meta, *rows, tail=b""):
        path.write_bytes(("\n".join(json.dumps(x) for x in [{"asama": "meta", **meta}, *rows])
                          + "\n").encode() + tail)

    def test_explicit_retry_reuses_good_and_retries_failed_and_never_recorded(self):
        args, meta, bank, good, failed = self.routing_retry_fixture()
        raw = self.bank.read_bytes()
        self.write_routing_checkpoint(args.unite_adaylarindan, meta, good, failed)
        original_checkpoint = args.unite_adaylarindan.read_bytes()
        phase = []

        def provider(prompt):
            payload = json.loads(prompt.split("\n", 1)[1])
            ids = [q["id"] for q in payload["sorular"]]
            if isinstance(payload["kaynak"], list):
                phase.append(("route", ids))
                return [{"id": qid, "unite": 6, "guven": .95} for qid in ids]
            phase.append(("evidence", ids))
            # Evidence may only start once the newly written journal is complete.
            verified = MATCHER.checkpoint_unit_routing(args.cikti, meta, bank)
            self.assertEqual([r["ids"] for r in verified], [["good"], ["failed", "unrecorded"]])
            return [{"id": qid, "karar": "aday", "konu": "6.1", "sayfa": 1,
                     "alinti": QUOTE, "aciklama": EXPLANATION} for qid in ids]

        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, "hata içeriyor"):
            MATCHER.unit_evidence_candidates(self.root, args, provider)
        self.assertFalse(args.cikti.exists())
        self.assertEqual(phase, [])

        args.basarisiz_unite_paketlerini_yinele = True
        with contextlib.redirect_stdout(io.StringIO()):
            MATCHER.unit_evidence_candidates(self.root, args, provider)
        self.assertEqual(phase, [("route", ["failed", "unrecorded"]),
                                 ("evidence", ["good", "failed", "unrecorded"])])
        recorded = [json.loads(line) for line in args.cikti.read_text().splitlines()]
        self.assertEqual(recorded[1], good)
        self.assertNotIn(failed, recorded)
        self.assertTrue(all(x["kanit_dogrulandi"] for x in recorded[-1]["sonuc"]))
        self.assertEqual(args.unite_adaylarindan.read_bytes(), original_checkpoint)
        self.assertEqual(self.bank.read_bytes(), raw)

    def test_interrupted_final_record_is_only_ignored_in_explicit_retry(self):
        args, meta, bank, good, _ = self.routing_retry_fixture()
        # Simulate interruption between bytes of a UTF-8 character in the last row.
        self.write_routing_checkpoint(args.unite_adaylarindan, meta, good,
                                      tail=b'{"asama":"unite","ids":["failed"],"hata":"\xc3')
        with self.assertRaisesRegex(ValueError, "JSONL"):
            MATCHER.checkpoint_unit_routing(args.unite_adaylarindan, meta, bank)
        self.assertEqual(MATCHER.checkpoint_unit_routing(args.unite_adaylarindan, meta, bank,
                                                         retry_failed=True), [good])
        # A malformed full record is corruption, not a torn append.
        self.write_routing_checkpoint(args.unite_adaylarindan, meta, good, tail=b'{invalid}\n')
        with self.assertRaisesRegex(ValueError, "JSONL"):
            MATCHER.checkpoint_unit_routing(args.unite_adaylarindan, meta, bank, retry_failed=True)

    def test_retry_does_not_waive_input_fingerprints_or_package_integrity(self):
        args, meta, bank, good, failed = self.routing_retry_fixture()
        cases = [
            (dict(meta, bankSha="stale"), (good, failed), "SHA"),
            (meta, (good, dict(failed, ids=["good"])), "yinelenen"),
            (meta, (good, dict(failed, ids=["foreign"])), "paket"),
            (meta, (good, dict(failed, sonuc=[{"id": "failed"}])), "hata içeriyor"),
            (meta, (dict(good, sonuc=[{"id": "failed"}]),), "kimlikleri"),
        ]
        for recorded_meta, rows, error in cases:
            with self.subTest(error=error):
                self.write_routing_checkpoint(args.unite_adaylarindan, recorded_meta, *rows)
                with self.assertRaisesRegex(ValueError, error):
                    MATCHER.checkpoint_unit_routing(args.unite_adaylarindan, meta, bank, retry_failed=True)

    def test_unsuccessful_retry_keeps_journal_and_never_starts_evidence(self):
        args, meta, bank, good, failed = self.routing_retry_fixture()
        self.write_routing_checkpoint(args.unite_adaylarindan, meta, good, failed)
        args.basarisiz_unite_paketlerini_yinele = True
        calls = []

        def provider(prompt):
            payload = json.loads(prompt.split("\n", 1)[1])
            calls.append(payload["kaynak"])
            return [{"id": "foreign", "unite": 6, "guven": .95}]

        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, "hata içeriyor"):
            MATCHER.unit_evidence_candidates(self.root, args, provider)
        self.assertEqual(len(calls), 1)
        self.assertIsInstance(calls[0], list)
        self.assertEqual(MATCHER.checkpoint_unit_routing(args.cikti, meta, bank, retry_failed=True), [good])
        persisted = [json.loads(line) for line in args.cikti.read_text().splitlines()]
        self.assertEqual(persisted[-1]["ids"], ["failed", "unrecorded"])
        self.assertEqual(persisted[-1]["sonuc"], [])
        self.assertIsNotNone(persisted[-1]["hata"])
        self.assertTrue(all(row["asama"] != "kanit" for row in persisted))

    def test_routing_only_finishes_checkpoint_without_evidence(self):
        args, meta, bank, good, _ = self.routing_retry_fixture()
        self.write_routing_checkpoint(args.unite_adaylarindan, meta, good)
        args.basarisiz_unite_paketlerini_yinele = True
        args.yalniz_yonlendir = True
        calls = []

        def provider(prompt):
            payload = json.loads(prompt.split("\n", 1)[1])
            self.assertIsInstance(payload["kaynak"], list)
            ids = [q["id"] for q in payload["sorular"]]
            calls.append(ids)
            return [{"id": qid, "unite": 6, "guven": .95} for qid in ids]

        with contextlib.redirect_stdout(io.StringIO()):
            MATCHER.unit_evidence_candidates(self.root, args, provider)
        self.assertEqual(calls, [["failed", "unrecorded"]])
        self.assertEqual([r["ids"] for r in MATCHER.checkpoint_unit_routing(args.cikti, meta, bank)],
                         [["good"], ["failed", "unrecorded"]])
        self.assertTrue(all(json.loads(line)["asama"] != "kanit" for line in args.cikti.read_text().splitlines()))

    def test_rejects_private_quote_in_explanation(self):
        self.entry["aciklama"] = QUOTE + " See also the specific context."
        original = self.prepare()
        with self.assertRaisesRegex(ValueError, "alıntısı"):
            self.run_evidence(True)
        self.assertEqual(self.bank.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
