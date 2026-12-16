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

    def test_rejects_private_quote_in_explanation(self):
        self.entry["aciklama"] = QUOTE + " See also the specific context."
        original = self.prepare()
        with self.assertRaisesRegex(ValueError, "alıntısı"):
            self.run_evidence(True)
        self.assertEqual(self.bank.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
