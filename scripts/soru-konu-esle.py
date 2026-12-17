#!/usr/bin/env python3
"""Link exam questions to their book topic (section) and fill missing unit numbers, one Gemini call per unit batch.

Usage: python3 scripts/soru-konu-esle.py <uni> <ders> [--paralel 6] [--hepsi] [--kuru]
Reads data/questions/<uni>/<ders>.json and the topics in src/data/calisma-odasi/<uni>--<ders>.json.
A question that already has a section keeps it (exam imports carry real ones) unless --hepsi is given.
Questions without unitNumber get both unit and topic from the whole book. Low-confidence answers
(guven < 0.6) and topics that do not exist in the book are left unlinked instead of guessed.
The study room's Sınav tab shows a topic's questions through this section field.
"""
import argparse
import json
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from itertools import chain
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
# 8 Dec: gemini-4-* answered 503 (high demand) for whole courses and every batch was dropped silently;
# fall back to the stable families and wait between rounds.
MODELLER = ["gemini-4-argon", "gemini-4-hydrogen", "gemini-pro-latest", "gemini-flash-latest"]
ATLA = re.compile(r"^(değerlendirme soruları|yararlanılan kaynaklar|yararlanılan ve önerilen kaynaklar|kaynakça|özet|özet \(devamı\)|kendimizi sınayalım|sıra sizde)", re.I)
PARTI = 30

ISTEM = """Sen {ders} dersinin kitabını iyi bilen bir öğretim elemanısın. Aşağıda kitabın konu listesi ve çoktan seçmeli sınav soruları var.
Her soru için, sorunun cevabının kitapta anlatıldığı EN ÖZEL konuyu seç (alt konu varsa alt konuyu). {unite_notu}
Konu numarasını yalnız listedeki numaralardan seç. Emin değilsen guven değerini düşük ver.

Yalnız JSON dizi döndür, başka hiçbir şey yazma:
[{{"id": "<soru kimliği>", "konu": "<konu no>", "unite": <ünite no>, "guven": <0 ile 1 arası>}}]

KONULAR (no | başlık | kitaptan kısa alıntı):
{konular}

SORULAR:
{sorular}
"""


def duz(html: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html or "")).strip()


def gemini(istem: str, *, attempts: int = 8, timeout: int = 900, models=None, response_fields=None) -> str:
    son = ""
    models = models or MODELLER
    for deneme in range(attempts):
        if deneme and deneme % len(models) == 0:
            time.sleep(30 * deneme)  # every model busy: back off before the next round
        model = models[deneme % len(models)]
        try:
            command = ["gapi", "generate", "--stdin", "--model", model]
            if response_fields is not None:
                schema = {"type":"object","properties":{"results":{"type":"array","items":{
                    "type":"object","properties":response_fields,"required":list(response_fields)}}},"required":["results"]}
                command += ["--stream=false", "--output-format", "json", "--body", json.dumps({"response_format":{
                    "type":"text","mime_type":"application/json","schema":schema}})]
            r = subprocess.run(command, input=istem, capture_output=True, text=True, timeout=timeout)
        except subprocess.TimeoutExpired:
            son = "sağlayıcı zaman aşımı"
            continue
        metin = "\n".join(s for s in r.stdout.splitlines() if not s.startswith("Interaction ID"))
        if response_fields is not None and r.returncode == 0:
            try:
                payload = metin.strip()
                fence = re.fullmatch(r"```(?:json)?\s*([\s\S]+?)\s*```", payload, re.IGNORECASE)
                body = json.loads(fence.group(1) if fence else payload)
                if isinstance(body, dict) and body.get("object") == "interaction":
                    pieces = []
                    def collect(node):
                        if isinstance(node, list):
                            for value in node:
                                collect(value)
                        elif isinstance(node,dict):
                            if node.get("type") == "text" and isinstance(node.get("text"),str):
                                pieces.append(node["text"])
                            else:
                                for key in ("content","output","outputs","steps"):
                                    if key in node:
                                        collect(node[key])
                    for key in ("steps","outputs","output"):
                        if key in body:
                            collect(body[key])
                            break
                    body = json.loads("".join(pieces))
                if isinstance(body, dict) and isinstance(body.get("results"), list):
                    return json.dumps(body["results"], ensure_ascii=False)
            except json.JSONDecodeError:
                pass
        m = re.search(r"\[[\s\S]*\]", metin)
        if response_fields is None and r.returncode == 0 and m:
            return m.group(0)
        if response_fields is not None:
            son = "structured-envelope-invalid" if r.returncode == 0 else f"structured-cli-exit-{r.returncode}"
        else:
            son = (r.stderr or r.stdout)[-300:]
    raise RuntimeError(f"yanıt alınamadı: {son}")


def konu_satiri(k: dict, uzun: int) -> str:
    return f"{k['no']} | {k['baslik']} | {duz(k.get('metin') or '')[:uzun]}"


def soru_satiri(q: dict) -> str:
    sec = q.get("options") or {}
    dogru = sec.get(q.get("correctAnswer"), "")
    return f"- id={q['id']} | {duz(q.get('text'))} | doğru cevap: {duz(dogru)}"


def isle(ders_adi: str, konular: list, parti: list, unite: int | None) -> list:
    if unite:
        kl = [k for k in konular if k["unite"] == unite]
        notu = f"Bütün sorular {unite}. üniteden; yalnız bu ünitenin konularını kullan."
        uzun = 260
    else:
        kl = konular
        notu = "Sorunun ünitesi bilinmiyor; bütün kitaptan en uygun konuyu seç ve ünitesini de yaz."
        uzun = 110
    istem = ISTEM.format(ders=ders_adi, unite_notu=notu, konular="\n".join(konu_satiri(k, uzun) for k in kl), sorular="\n".join(soru_satiri(q) for q in parti))
    return json.loads(gemini(istem))


import collections, unicodedata
from pathlib import Path
SLUGS="anne-baba-egitimi okul-oncesi-donemde-duyu-egitimi ilkokula-hazirlik oyun-ve-oyun-terapisi cocuk-gelisimi-uygulamalari-i cocuklukta-yabanci-dil-olarak-turkce-ogretimi gelisimsel-psikopatoloji okul-oncesi-egitim-programlari-ii aile-danismanligi ahlaki-gelisim-ve-degerler-egitimi cocuk-gelisimi-arastirmalari cocuk-ve-muzik erken-cocukluk-doneminde-yabanci-dil-egitimi cocuk-gelisiminde-girisimcilik cocuklukta-beyin-gelisimi cocuk-gelisimi-uygulamalari-ii risk-altinda-bulunan-cocuklar-ve-egitimleri yonetim-ve-liderlik aile-danismanligi ahlaki-gelisim-ve-degerler-egitimi cocuk-gelisimi-arastirmalari okul-oncesi-egitim-programlari-ii".split()
SKIP=re.compile(r"^(ozet|kaynakca|giris|degerlendirme sorulari|bolum ozeti|birlikte dusunelim|kazanimlar|sorular|sonuc)$")
def norm(s):
    s=unicodedata.normalize("NFKD",s.casefold().replace("ı","i"))
    return " ".join(re.findall("[a-z0-9]+","".join(x for x in s if not unicodedata.combining(x))))
def revizyon_update(root,slug,new,base,apply):
    f=root/"data/questions/auzef"/f"{slug}.json"
    if not f.is_file():return {"eksik":"soru dosyası"}
    src=f"src/data/calisma-odasi/auzef--{slug}.json"
    oldraw=subprocess.run(["git","show",f"{base}:{src}"],cwd=root,capture_output=True,text=True)
    old=json.loads(oldraw.stdout) if oldraw.returncode==0 else {}
    before={str(t["no"]):t["baslik"] for t in old.get("konular",[]) if "no" in t and "baslik" in t}
    newtopics={str(n):v[0] for n,v in new["topics"].items()}
    if apply:
        catalog=json.loads((root/"data/konular/auzef"/f"{slug}.json").read_text())
        def walk(items):
            for node in items:
                yield str(node["no"]),node["baslik"]
                yield from walk(node.get("alt",[]))
        catalog_topics=dict(pair for unit in catalog["uniteler"] for pair in walk(unit.get("konular",[])))
        actual={str(unit["unite"]):norm(unit["baslik"]) for unit in catalog["uniteler"]}
        if actual!={str(n):norm(h) for n,h in new["units"].items()}:
            raise ValueError(f"{slug}: active unit catalogue differs from extracted PDF")
        newtopics={n:h for n,h in newtopics.items() if n in catalog_topics and norm(h)==norm(catalog_topics[n])}
    bins=collections.defaultdict(list)
    for no,head in newtopics.items():
        h=norm(head)
        if len(h)>=12 and not SKIP.fullmatch(h):bins[h].append(no)
    counts=collections.Counter()
    qrows=json.loads(f.read_text())
    out=[]
    for raw in qrows:
        q=raw.copy()
        prior=q.get("oncekiMufredat",{"unite":q.get("unitNumber"),"konu":q.get("section")})
        main=int(prior.get("unite") or 0); section=str(prior.get("konu") or "")
        heading=before.get(section,""); h=norm(heading)
        matches=bins.get(h,[])
        # Only accept a question-text fallback with one distinctive, literal book heading.
        # Year and booklet provenance are deliberately ignored.
        if not matches:
            opt=q.get("options") or {}
            right=opt.get(q.get("correctAnswer"),"") if isinstance(opt,dict) else ""
            witness=" "+norm(" ".join(str(x or "") for x in [duz(q.get("text")),duz(right)]))+" "
            found_by_text={xs[0] for tag,xs in bins.items() if len(xs)==1 and len(tag.split())>=3 and len(tag)>=22 and " "+tag+" " in witness}
            if len(found_by_text)==1:
                matches=list(found_by_text)
        if len(matches)==1:
            found=matches[0]
            q["section"]=found;q["unitNumber"]=int(found.split(".")[0])
            label="guncel-konu" if not heading else ("ayni-konu" if section==found else "konu-tasindi")
        elif slug=="cocuk-gelisimi-uygulamalari-i" and main in {11,12} and heading and str(main) not in new["units"] and not matches and len(h)>=12 and not SKIP.fullmatch(h):
            q.pop("section",None);q["unitNumber"]=0;label="eski-mufredat"
        else:
            q.pop("section",None)
            q["unitNumber"]=main if str(main) in new["units"] else 0
            label="belirsiz"
        q["mufredatDurumu"]=label
        q["oncekiMufredat"]=prior
        counts[label]+=1
        for key,value in raw.items():
            if key not in {"section","unitNumber","mufredatDurumu","oncekiMufredat"}:assert q[key]==value
        out.append(q)
    assert [q.get("id") for q in qrows]==[q.get("id") for q in out]
    if apply:
        tmp=f.with_suffix(".mufredat.tmp")
        tmp.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n")
        tmp.replace(f)
    return dict(counts)

# Vetted wording in question stems, independent of exam year and option distractors.
# Sources: 15 Dec 2026 AUZEF books and matching numbered section catalogue.
KANITLI_ESLESTIRMELER = {"cocuk-gelisimi-uygulamalari-i":{"2.1":"cocugu tanima ve degerlendirme.{0,45}amac","9.4":"(?=.*aile danismanligi merkez)(?=.*(?:acma|kurma))"},"ilkokula-hazirlik":{"1.3":"(?=.*hazirbulunuslug)(?=.*(?:stanley hall|arnold gess|degerlendiren kuramlar))","5.1.1":"1924.{0,15}ilkokul program","5.1.2":"1926.{0,15}ilkokul program","5.1.3":"1936.{0,15}ilkokul program","5.1.4":"1948.{0,15}ilkokul program","5.1.5":"(?:1962|1968).{0,15}ilkokul program","5.2.1":"1998.{0,15}(?:ilkokul|ilkogretim) program","5.2.2":"2005.{0,15}(?:ilkokul|ilkogretim) program","5.2.3":"2018.{0,15}ilkokul program","6.2.1":"otoriter.{0,12}(?:aile|ebeveyn)","6.2.2":"asiri hosgorulu.{0,12}(?:aile|ebeveyn)","6.2.3":"ilgisiz.{0,12}(?:aile|ebeveyn)","6.2.4":"demokratik.{0,12}(?:aile|ebeveyn)"},"oyun-ve-oyun-terapisi":{"6.6":"(?=.*filial terap)(?=.*ev uygulama)","6.8":"(?=.*filial terap)(?=.*etkilil)(?=.*arastirma)","1.3":"oyunun terapotik islev","2.1":"oyun terapisi odas.{0,35}fiziksel duzen","4.4":"(?=.*ebeveyn danismanlik)(?=.*(?:amac|landreth))"},"cocuklukta-yabanci-dil-olarak-turkce-ogretimi":{"8.3.2.2":"(?=.*girdi)(?=.*(?:ozgun|gercek hayattaki durum|gercek hayatta kullanilan))","3.1":"soz varligi.{0,30}(?:tanim|ilgili soyle|bir dilde var olan)"}}

def revizyon_kanitli(root,slug,source,apply):
    path=root/"data/questions/auzef"/f"{slug}.json"
    catalog=json.loads((root/"data/konular/auzef"/f"{slug}.json").read_text())
    def walk(items):
        for t in items:
            yield str(t["no"]), t["baslik"]
            yield from walk(t.get("alt",[]))
    available=dict(pair for unit in catalog["uniteler"] for pair in walk(unit.get("konular",[])))
    safe={n:p for n,p in KANITLI_ESLESTIRMELER.get(slug,{}).items()
          if n in available and n in source["topics"] and norm(available[n])==norm(source["topics"][n][0])}
    before=json.loads(path.read_text())
    after=[]; stats=collections.Counter()
    for q in before:
        prev=q.get("oncekiMufredat") or {}
        section=str(prev.get("konu") or "")
        matches=[n for n,p in safe.items() if re.search(p,norm(duz(q["text"])))]
        if q.get("mufredatDurumu")=="belirsiz" and section and len(matches)==1:
            n=matches[0]
            after.append({**q,"section":n,"unitNumber":int(n.split(".")[0]),"mufredatDurumu":"ayni-konu" if n==section else "konu-tasindi"})
            stats[n]+=1
        else:
            after.append(q)
    assert [q["id"] for q in before]==[q["id"] for q in after]
    if apply and stats:
        tmp=path.with_suffix(".mufredat.tmp")
        tmp.write_text(json.dumps(after,ensure_ascii=False,indent=2)+"\n")
        tmp.replace(path)
    return dict(stats)


def revizyon_run(args):
    root=Path.cwd(); p=Path(args.index)
    sources={b["index"]:b for i in range(4) for b in json.loads((p/f"source-fixed-{i}.json").read_text())}
    for i in args.ids:
        result=revizyon_kanitli(root,SLUGS[i],sources[i],args.apply) if args.kanitli_ek else revizyon_update(root,SLUGS[i],sources[i],args.base,args.apply)
        print(SLUGS[i],result,flush=True)



def revizyon_dosyadan(root, review_path, pdf_path, apply=False):
    # Import only in the explicit current-book workflow. Old CLI and tests stay usable.
    import hashlib
    import os
    import tempfile
    import pymupdf

    def digest(content):
        return hashlib.sha256(content).hexdigest()

    review = json.loads(review_path.read_bytes())
    slug = review["slug"]
    if not re.fullmatch(r"[a-z0-9-]+", slug):
        raise ValueError("Ders kodu geçersiz.")
    qpath = root / "data" / "questions" / "auzef" / f"{slug}.json"
    catalogue = json.loads((root / "data" / "konular" / "auzef" / f"{slug}.json").read_bytes())
    bank_bytes = qpath.read_bytes()
    pdf_bytes = pdf_path.read_bytes()
    if digest(bank_bytes) != review["bankSha"]:
        raise ValueError("Soru bankası inceleme sürümünden farklı; aynı değişiklik tekrar uygulanmadı.")
    if digest(pdf_bytes) != review["books"]["sha256"]:
        raise ValueError("PDF inceleme sürümünden farklı; yayımlama durdu.")
    source_canon = {str(unit["unite"]): str(unit["baslik"]) for unit in catalogue["uniteler"]}

    def walk(items):
        for item in items:
            yield item
            yield from walk(item.get("alt", []))

    current = {
        (int(u["unite"]), str(t["no"])): t
        for u in catalogue["uniteler"] for t in walk(u["konular"])
    }
    rows = json.loads(bank_bytes)
    ids = collections.Counter(str(q["id"]) for q in rows)
    accepted = review["matches"]
    if not accepted:
        raise ValueError("Onaylı soru eşleşmesi yok.")
    requested = {}
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    for entry in accepted:
        qid = str(entry["id"])
        no, unit, page = str(entry["konu"]), entry["unite"], entry["sayfa"]
        if (qid in requested or ids[qid] != 1 or type(unit) is not int
            or not re.fullmatch(r"\d+(?:\.\d+)+", no)
            or int(no.split(".")[0]) != unit or str(unit) not in source_canon):
            raise ValueError(f"{qid}: soru kimliği ya da konu/ünite geçersiz.")
        topic = current.get((unit, no))
        heading = entry.get("baslik")
        if not topic or not isinstance(heading, str) or norm(topic["baslik"]) != norm(heading):
            raise ValueError(f"{qid}: konu güncel katalogda yok.")
        evidence = norm(entry.get("kitapAlintisi") or "")
        if (type(page) is not int or not 1 <= page <= len(doc)
            or len(evidence.split()) < 6 or not str(entry.get("elleDenetim") or "").strip()):
            raise ValueError(f"{qid}: kitap sayfası, alıntı veya editör kararı eksik.")
        # A quote may continue on exactly the following page.
        pages = {sort: [norm(doc[j].get_text(sort=sort)) for j in range(page-1, min(page+1, len(doc)))] for sort in (False, True)}
        if not any(evidence in " ".join(seq) for seq in pages.values()):
            raise ValueError(f"{qid}: alıntı birebir kaynak PDF'de bulunamadı.")
        explanation = entry.get("aciklama")
        only_explanation = entry.get("yalnizAciklama", False)
        if type(only_explanation) is not bool or (only_explanation and explanation is None):
            raise ValueError(f"{qid}: açıklama modu geçersiz.")
        if explanation is not None:
            if not isinstance(explanation, str) or not 8 <= len(explanation.split()) <= 180:
                raise ValueError(f"{qid}: açıklama 8–180 sözcük olmalı.")
            if evidence in norm(explanation):
                raise ValueError(f"{qid}: özel kitap alıntısı açıklamaya kopyalanamaz.")
        requested[qid] = entry

    explanation_count = 0
    for q in rows:
        qid = str(q["id"])
        entry = requested.get(qid)
        if not entry:
            continue
        prior = q.get("oncekiMufredat")
        if prior != entry["oncekiMufredat"] or duz(q.get("text")) != entry["soru"]:
            raise ValueError(f"{qid}: soru veya kaynak provenansı incelemeden sonra değişmiş.")
        no, unit = str(entry["konu"]), entry["unite"]
        if entry.get("yalnizAciklama"):
            if (q.get("mufredatDurumu") not in {"guncel-konu", "ayni-konu", "konu-tasindi"}
                or str(q.get("section")) != no or q.get("unitNumber") != unit):
                raise ValueError(f"{qid}: yalnız güncel ve aynı konuya bağlı soruya açıklama yazılabilir.")
        else:
            if q.get("mufredatDurumu") != "belirsiz":
                raise ValueError(f"{qid}: yalnız belirsiz soru yeniden eşlenebilir.")
            old_no = prior.get("konu") if prior else None
            q["section"], q["unitNumber"] = no, unit
            q["mufredatDurumu"] = "ayni-konu" if no == str(old_no) else "konu-tasindi" if old_no else "guncel-konu"
        if "aciklama" in entry:
            if str(q.get("explanation") or "").strip():
                raise ValueError(f"{qid}: mevcut açıklama üzerine otomatik yazılamaz.")
            q["explanation"] = entry["aciklama"].strip()
            explanation_count += 1
    if apply:
        if qpath.read_bytes() != bank_bytes:
            raise ValueError("Soru bankası eşzamanlı değişti; yazılmadı.")
        fd, name = tempfile.mkstemp(prefix=qpath.name + ".", suffix=".tmp", dir=qpath.parent)
        staged = Path(name)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as out:
                json.dump(rows, out, ensure_ascii=False, indent=2)
                out.write("\n")
            staged.chmod(qpath.stat().st_mode & 0o777)
            staged.replace(qpath)
        finally:
            staged.unlink(missing_ok=True)
    print(json.dumps({"ders":slug,"onayli":len(requested),"aciklama":explanation_count,"yazildi":apply}, ensure_ascii=False))
    return rows

def evidence_question_batches(rows, source, row_payload, *, max_questions=40,
                              context_bytes=116000, output_bytes_per_question=1800):
    """Pack evidence only using exact UTF-8 input bytes and pessimistic output reserve."""
    if not 1 <= max_questions <= 40:
        raise ValueError("Kanıt paketi üst sınırı 1–40 olmalı.")
    # JSON prompt wrapper, instruction text and CLI response schema reserve.
    fixed_bytes = len(json.dumps({"kaynak":source,"sorular":[]}, ensure_ascii=False).encode("utf-8")) + 4096
    result = []
    current = []
    used = fixed_bytes
    for row in rows:
        item_bytes = len(json.dumps(row_payload(row),ensure_ascii=False).encode("utf-8")) + (2 if current else 0)
        reserve = output_bytes_per_question + item_bytes
        if fixed_bytes + reserve > context_bytes:
            raise ValueError("Tek soru, kaynak ve ayrılan yanıt bütçesine sığmıyor.")
        if current and (len(current) == max_questions or used + reserve > context_bytes):
            result.append(current)
            current = []
            used = fixed_bytes
            reserve -= 2
        current.append(row)
        used += reserve
    if current:
        result.append(current)
    return result


def evidence_page_windows(pages, first, last, max_chars=48000):
    """Cover every page in bounded contiguous windows; no clipped evidence."""
    windows = []
    group = {}
    size = 0
    for page in range(first, last + 1):
        text = pages[page]
        if len(text) > max_chars:
            raise ValueError("Tek fiziksel sayfa kanıt sınırını aşıyor.")
        if group and size + len(text) > max_chars:
            windows.append(group)
            previous = page - 1
            group = {previous:pages[previous]} if len(pages[previous]) + len(text) <= max_chars else {}
            size = sum(map(len,group.values()))
        group[page] = text
        size += len(text)
    if group:
        windows.append(group)
    return windows


def checkpoint_unit_routing(path, expected_meta, by_id, *, retry_failed=False):
    """Validate the same inputs; explicit retry may recover only successful packets."""
    lines = path.read_bytes().splitlines(keepends=True)
    rows = []
    for n, line in enumerate(lines):
        if not line.strip():
            continue
        try:
            rows.append(json.loads(line))
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            # The writer appends complete newline-terminated records. A crash may tear
            # off the last one; only explicit retry can treat it as never recorded.
            if retry_failed and n == len(lines) - 1 and not line.endswith((b"\n", b"\r")):
                break
            raise ValueError("Ünite yönlendirme dosyası geçerli JSONL değil.") from exc
    if not rows or rows[0] != {"asama":"meta", **expected_meta}:
        raise ValueError("Aday dosyasının banka, kitap veya indeks SHA değeri farklı.")
    seen = set()
    groups = []
    for row in rows[1:]:
        if not isinstance(row, dict):
            raise ValueError("Ünite yönlendirme dosyasında geçersiz kayıt var.")
        if row.get("asama") == "kanit":
            continue
        ids = row.get("ids")
        results = row.get("sonuc")
        if (row.get("asama") != "unite"
            or not isinstance(ids, list) or not ids or not isinstance(results, list)
            or any(not isinstance(i,str) or i not in by_id or i in seen for i in ids)
            or len(set(ids)) != len(ids)):
            raise ValueError("Ünite yönlendirme dosyasında eksik ya da yinelenen paket var.")
        error = row.get("hata")
        if error is not None:
            if not retry_failed or not isinstance(error, str) or not error.strip() or results:
                raise ValueError("Ünite yönlendirme paketi hata içeriyor.")
            seen.update(ids)
            continue
        output_ids = [str(item.get("id")) for item in results if isinstance(item,dict)]
        if len(output_ids) != len(results) or len(output_ids) != len(ids) or set(output_ids) != set(ids):
            raise ValueError("Ünite yönlendirme kimlikleri paketle farklı.")
        seen.update(ids)
        groups.append(row)
    if not retry_failed and seen != set(by_id):
        raise ValueError("Ünite yönlendirme dosyası bankanın tamamına ulaşmamış.")
    return groups


def unit_evidence_candidates(root, args, provider=None):
    """Build review artifacts only: bank -> unit router -> one physical book unit per evidence request."""
    import hashlib
    import os
    import pymupdf
    routing_fields = {"id":{"type":"string"}, "unite":{"type":["integer","null"]}, "guven":{"type":"number"}}
    evidence_fields = {"id":{"type":"string"}, "karar":{"type":"string","enum":["aday","bekle","cevap-celisiyor"]},
                       "konu":{"type":["string","null"]},"sayfa":{"type":["integer","null"]},
                       "alinti":{"type":["string","null"]},"aciklama":{"type":["string","null"]}}
    slug = args.ders
    if not re.fullmatch(r"[a-z0-9-]+", slug):
        raise ValueError("Ders kodu geçersiz.")
    bank_path = root / "data/questions/auzef" / f"{slug}.json"
    bank_bytes, pdf_bytes, index_bytes = bank_path.read_bytes(), args.kitap.read_bytes(), args.indeks.read_bytes()
    sha = lambda data: hashlib.sha256(data).hexdigest()
    meta = {"slug": slug, "bankSha": sha(bank_bytes), "books": {"sha256": sha(pdf_bytes)}, "indexSha": sha(index_bytes)}
    bank = json.loads(bank_bytes)
    by_id = {str(q["id"]):q for q in bank}
    if len(by_id) != len(bank) or not bank:
        raise ValueError("Soru bankası boş veya yinelenen kimlik var.")
    unit_rows = json.loads(index_bytes)["uniteler"]
    units = {int(item["no"]):item for item in unit_rows}
    portal = json.loads((root / "data/konular/auzef" / f"{slug}.json").read_bytes())
    def walk(items):
        for item in items:
            yield item
            yield from walk(item.get("alt", []))
    canonical = {(int(u["unite"]), str(t["no"])): t["baslik"] for u in portal["uniteler"] for t in walk(u["konular"])}
    book_topics = {(n, str(t["no"])): t["metin"] for n, u in units.items() for t in u["basliklar"]}
    if set(canonical) != set(book_topics) or any(norm(canonical[k]) != norm(book_topics[k]) for k in canonical):
        raise ValueError("Portal ile güncel kitap konu indeksi aynı değil.")
    groups = collections.Counter(str(q.get("unitNumber") or "etiketsiz") for q in bank)
    book_sha = args.kitap_sha256
    if not re.fullmatch(r"[a-f0-9]{64}", book_sha) or book_sha != meta["books"]["sha256"]:
        raise ValueError("Güncel fiziksel PDF SHA ile uyuşmuyor.")
    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as book:
        ranges = {n: tuple(u["kaynak_sayfalari"]) for n,u in units.items()}
        if any(not 1 <= first <= last <= len(book) for first,last in ranges.values()):
            raise ValueError("Fiziksel ünite sayfa aralığı geçersiz.")
        pages = {i+1: duz(page.get_text()) for i,page in enumerate(book)}
    chunks = lambda rows: [rows[i:i+args.paket] for i in range(0,len(rows),args.paket)]
    task_batches = chunks(bank)
    print(json.dumps({"ders":slug,"soru":len(bank),"uniteler":len(units),"konu":len(canonical),"ilkTurPaket":len(task_batches),
                      "eskiEtiketDagilimi":groups,"kaynakSayfalari":ranges},ensure_ascii=False),flush=True)
    if args.kuru:
        return
    if not 1 <= args.paralel <= 4 or not 1 <= args.paket <= 24:
        raise ValueError("Paralellik 1–4, paket boyutu 1–24 olmalı.")
    if args.cikti is None:
        raise ValueError("Aday dosyası gerekli.")
    checkpoint = getattr(args, "unite_adaylarindan", None)
    retry_failed = getattr(args, "basarisiz_unite_paketlerini_yinele", False)
    routing_only = getattr(args, "yalniz_yonlendir", False)
    if retry_failed and not checkpoint:
        raise ValueError("Başarısız paketleri yinelemek için ünite aday dosyası gerekir.")
    resumed = checkpoint_unit_routing(checkpoint, meta, by_id, retry_failed=retry_failed) if checkpoint else None
    if retry_failed:
        # Bank order remains authoritative. Failed and never-recorded IDs are
        # retried identically; IDs from valid successful records are not charged twice.
        reused_ids = {qid for row in resumed for qid in row["ids"]}
        task_batches = chunks([q for q in bank if str(q["id"]) not in reused_ids])
    selected_unit = getattr(args, "yalniz_unite", None)
    selected_units = set(selected_unit if isinstance(selected_unit,list) else [selected_unit]) if selected_unit is not None else None
    evidence_checkpoints = getattr(args, "kanit_adaylarindan", None) or []
    max_questions = getattr(args, "en_cok_soru", None)
    if (max_questions is not None or evidence_checkpoints) and resumed is None:
        raise ValueError("Sınırlı kanıt çalışması için tamamlanmış ünite aday dosyası gerekir.")
    if selected_units is not None and not selected_units <= set(units):
        raise ValueError("Seçilen ünite kitapta yok.")
    if max_questions is not None and not 1 <= max_questions <= 24:
        raise ValueError("Sınırlı kanıt çalışması 1–24 soruyu kapsayabilir.")
    with os.fdopen(os.open(args.cikti,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"w") as output:
        output.write(json.dumps({"asama":"meta",**meta},ensure_ascii=False)+"\n")
        output.flush()
        def summary(q):
            return {"id":str(q["id"]),"soru":duz(q.get("text")),"secenekler":q.get("options"),"anahtar":q.get("correctAnswer")}
        def request(prompt, rows, source, fields):
            expected = {str(q["id"]) for q in rows}
            payload = prompt + "\n" + json.dumps({"kaynak":source,"sorular":[summary(q) for q in rows]},ensure_ascii=False)
            results = provider(payload) if provider is not None else json.loads(gemini(
                payload + "\nSonucu results alanı altında döndür.", attempts=2, timeout=90,
                models=("gemini-flash-latest","gemini-pro-latest"), response_fields=fields))
            if not isinstance(results,list):
                raise ValueError("Sağlayıcı dizi döndürmedi.")
            ids = [str(item.get("id")) for item in results if isinstance(item,dict)]
            if len(ids)!=len(results) or len(ids)!=len(expected) or set(ids)!=expected:
                raise ValueError("Sağlayıcı eksik veya yinelenen soru kimliği döndürdü.")
            return results
        outlines = [{"unite":n,"baslik":u["baslik"],"konular":[h["metin"] for h in u["basliklar"]]} for n,u in units.items()]
        grouped = {n:[] for n in units}
        def parallel(ex, batches, task, stage):
            futures={ex.submit(task,item):item for item in batches}
            for i,f in enumerate(as_completed(futures),1):
                item=futures[f]; result=[]; error=None
                try:
                    result=f.result()
                except Exception as exc:
                    error=type(exc).__name__
                    structured_reason = re.fullmatch(r"yanıt alınamadı: (structured-envelope-invalid|structured-cli-exit-\d+|sağlayıcı zaman aşımı)", str(exc))
                    if structured_reason:
                        error += ":" + structured_reason.group(1)
                source_rows = item if stage=="unite" else item[1]
                output.write(json.dumps({"asama":stage,"ids":[str(q["id"]) for q in source_rows],"sonuc":result,"hata":error},ensure_ascii=False)+"\n")
                output.flush()
                print(f"{stage} {i}/{len(batches)}: {len(result)} aday" + ("; tekrar incele" if error else ""),flush=True)
                yield result
        with ThreadPoolExecutor(max_workers=args.paralel) as ex:
            def classify(rows):
                return request("Yalnız ünite ve konu başlıklarından hareketle her sorunun en olası güncel ünitesini seç. Belirsiz, eski ya da kanıt bulunamazsa unite null. Eski etiketi varsayma. Yalnız JSON dizi [{id,unite,guven}], her ID bir kere.",rows,outlines,routing_fields)
            if resumed is not None:
                for row in resumed:
                    output.write(json.dumps(row, ensure_ascii=False)+"\n")
                output.flush()
            routing_results = chain(
                (row["sonuc"] for row in (resumed or [])),
                parallel(ex, task_batches, classify, "unite") if resumed is None or retry_failed else (),
            )
            for result in routing_results:
                for item in result:
                    n = item.get("unite"); score = item.get("guven")
                    if type(n) is int and n in grouped and type(score) in (float,int) and .7 <= score <= 1:
                        grouped[n].append(by_id[str(item["id"])])
            if retry_failed or routing_only:
                # Preserve the output journal on failure, but do not commission
                # evidence on a resumed file until every ID has a valid outcome.
                output.flush()
                checkpoint_unit_routing(args.cikti, meta, by_id)
            if routing_only:
                print("Ünite yönlendirmesi tam; kaynak açıklaması başlatılmadı.", flush=True)
                return

            def evidence(item):
                n, rows = item
                first,last=ranges[n]
                topics={code:title for (u,code),title in canonical.items() if u==n}
                windows=evidence_page_windows(pages, first, last)
                by_question={str(q["id"]):[] for q in rows}
                for window in windows:
                    source={"unit":n,"topics":topics,"pages":window}
                    out=request("Sadece verilen güncel üniteyi kullan. Her ID için en dar konu kodu, fiziksel sayfa, 6–18 sözcük harfi harfine kaynak, özgün 8–180 sözcük açıklama. Konu, birebir kitap alıntısı ve özgün açıklama mevcutsa karar=aday. Cevap anahtarı kaynakla çelişirse karar=cevap-celisiyor; konu veya kanıt yoksa karar=bekle ve kanıt alanlarına null yaz. JSON dizi [{id,karar,konu,sayfa,alinti,aciklama}]. Hiçbir seçeneği zorla eşleme.",rows,source,evidence_fields)
                    for result in out:
                        no,page=result.get("konu"),result.get("sayfa")
                        quote,explanation=result.get("alinti"),result.get("aciklama")
                        ok=(result.get("karar")=="aday" and isinstance(no,str) and (n,no) in canonical and type(page) is int
                            and page in window and isinstance(quote,str) and 6<=len(quote.split())<=18
                            and norm(quote) in norm(pages[page]) and isinstance(explanation,str) and 8<=len(explanation.split())<=180
                            and norm(quote) not in norm(explanation))
                        result["unit"]=n
                        result["kanit_dogrulandi"]=bool(ok)
                        by_question[str(result["id"])].append(result)
                merged=[]
                for qid, results in by_question.items():
                    strict=[r for r in results if r["kanit_dogrulandi"]]
                    conflicting=next((r for r in results if r.get("karar")=="cevap-celisiyor"),None)
                    if conflicting is not None:
                        item=conflicting
                    elif len({r["konu"] for r in strict})>1:
                        item={"id":qid,"unit":n,"karar":"bekle","kanit_dogrulandi":False,
                              "neden":"farkli-sayfa-paketlerinde-farkli-konu"}
                    else:
                        item=strict[0] if strict else results[0]
                    merged.append(item)
                return merged
            restored = {}
            routed_units = {str(q["id"]): n for n, rows in grouped.items() for q in rows}
            for path in evidence_checkpoints:
                checkpoint_unit_routing(path, meta, by_id)
                for rec in map(json.loads, path.read_text().splitlines()):
                    if rec.get("asama") != "kanit" or rec.get("hata") is not None:
                        continue
                    for result in rec.get("sonuc", []):
                        qid = str(result.get("id"))
                        n, no, page = result.get("unit"), result.get("konu"), result.get("sayfa")
                        quote, explanation = result.get("alinti"), result.get("aciklama")
                        if (type(n) is not int or n != routed_units.get(qid) or qid not in rec["ids"]
                            or (selected_units is not None and n not in selected_units)
                            or not result.get("kanit_dogrulandi") or result.get("karar") != "aday"
                            or not isinstance(no,str) or (n,no) not in canonical
                            or type(page) is not int or not ranges[n][0] <= page <= ranges[n][1]
                            or not isinstance(quote,str) or not 6 <= len(quote.split()) <= 18
                            or norm(quote) not in norm(pages[page])
                            or not isinstance(explanation,str) or not 8 <= len(explanation.split()) <= 180
                            or norm(quote) in norm(explanation)):
                            continue
                        if qid in restored and restored[qid] != result:
                            raise ValueError("Aynı soru için önceki kanıt kayıtları çelişiyor.")
                        restored[qid] = result
            if restored:
                output.write(json.dumps({"asama":"kanit","ids":list(restored),"sonuc":list(restored.values()),
                                         "hata":None,"yenidenKullanildi":True},ensure_ascii=False)+"\n")
                output.flush()
            evidence_batches=[]
            remaining=max_questions
            for n, rows in sorted(grouped.items()):
                if selected_units is not None and n not in selected_units:
                    continue
                rows=[q for q in rows if str(q["id"]) not in restored]
                if remaining is not None:
                    rows=rows[:remaining]
                    remaining-=len(rows)
                if not rows:
                    continue
                first,last=ranges[n]
                windows=evidence_page_windows(pages, first, last)
                topics={code:title for (u,code),title in canonical.items() if u==n}
                unit_source={"unit":n,"topics":topics}
                largest=max(windows,key=lambda window: len(json.dumps(window,ensure_ascii=False).encode("utf-8")))
                max_evidence_questions=getattr(args,"kanit_paket_ust",None) or args.paket
                batches=evidence_question_batches(rows, {**unit_source,"pages":largest}, summary,
                                                  max_questions=max_evidence_questions)
                evidence_batches.extend((n,b) for b in batches)
            for _ in parallel(ex,evidence_batches,evidence,"kanit"):
                pass
        if bank_path.read_bytes()!=bank_bytes:
            print("Banka değişti: aday dosyası yalnız başlangıç SHA için geçerlidir.",flush=True)
        print("Aday denetimi bitti; bankaya yazılmadı.",flush=True)


def main() -> None:
    if len(sys.argv) > 1 and sys.argv[1] == "--mufredat-unite-adaylari":
        p = argparse.ArgumentParser(description="Tüm bankayı önce üniteye, sonra ünite kitabıyla konu ve açıklama adayına ayırır; bankaya yazmaz.")
        p.add_argument("--ders", required=True)
        p.add_argument("--indeks", type=Path, required=True)
        p.add_argument("--kitap", type=Path, required=True)
        p.add_argument("--kitap-sha256", required=True)
        p.add_argument("--cikti", type=Path)
        p.add_argument("--unite-adaylarindan", type=Path, help="Aynı banka/kitap/indeks SHA taşıyan yönlendirme JSONL dosyasını yeniden kullan; varsayılan olarak tam olmalı.")
        p.add_argument("--basarisiz-unite-paketlerini-yinele", action="store_true",
                       help="Açıkça istenirse yarım veya hatalı yönlendirmeyi sürdür, yalnız başarısız ya da kaydedilmemiş kimlikleri yeniden iste.")
        p.add_argument("--yalniz-yonlendir", action="store_true", help="Tam ünite yönlendirmesini doğrula ve kanıt isteği başlatmadan dur.")
        p.add_argument("--yalniz-unite", type=int, action="append", help="Birden çok ünite için tekrarlanabilir.")
        p.add_argument("--kanit-adaylarindan", type=Path, action="append", help="Aynı kaynaklara bağlı, tekrar doğrulanan eski kanıt adaylarını yeniden kullan.")
        p.add_argument("--en-cok-soru", type=int)
        p.add_argument("--paralel", type=int, default=3, choices=range(1,5))
        p.add_argument("--kanit-paket-ust", type=int, choices=range(1,41),
                       help="Yalnız kanıt aşaması. Gerçek UTF-8 bağlam + yanıt payı sığarsa en çok 40; yoksa küçülür.")
        p.add_argument("--paket", type=int, default=20, choices=range(1,25))
        p.add_argument("--kuru", action="store_true")
        unit_evidence_candidates(KOK, p.parse_args(sys.argv[2:]))
        return
    if len(sys.argv) > 1 and sys.argv[1] == "--mufredat-kanitli-dosya":
        r = argparse.ArgumentParser()
        r.add_argument("--inceleme", type=Path, required=True)
        r.add_argument("--kitap", type=Path, required=True)
        r.add_argument("--apply", action="store_true")
        a = r.parse_args(sys.argv[2:])
        revizyon_dosyadan(KOK, a.inceleme, a.kitap, a.apply)
        return
    if len(sys.argv)>1 and sys.argv[1]=="--mufredat-revizyonu":
        r=argparse.ArgumentParser()
        r.add_argument("--index",required=True);r.add_argument("--base",required=True)
        r.add_argument("--apply",action="store_true");r.add_argument("--kanitli-ek",action="store_true");r.add_argument("ids",type=int,nargs="+")
        revizyon_run(r.parse_args(sys.argv[2:]));return
    ap = argparse.ArgumentParser()
    ap.add_argument("uni")
    ap.add_argument("ders")
    ap.add_argument("--paralel", type=int, default=6)
    ap.add_argument("--hepsi", action="store_true", help="also relink questions that already have a section")
    ap.add_argument("--tum-kitap", action="store_true", help="search across all units for unlinked questions and fix wrong unitNumber")
    ap.add_argument("--kuru", action="store_true", help="print the plan, write nothing")
    a = ap.parse_args()

    soru_yolu = KOK / "data" / "questions" / a.uni / f"{a.ders}.json"
    oda = KOK / "src" / "data" / "calisma-odasi"
    paket_yolu = oda / f"{a.uni}--{a.ders}.json"
    if not paket_yolu.exists():  # ATA AÖF study rooms are stored without the institution prefix
        paket_yolu = oda / f"{a.ders}.json"
    paket = json.loads(paket_yolu.read_text())
    if paket.get("uni") and paket["uni"] != a.uni:
        sys.exit(f"{paket_yolu.name} belongs to {paket['uni']}, not {a.uni}")
    sorular = json.loads(soru_yolu.read_text())
    konular = [k for k in paket["konular"] if not ATLA.match(k["baslik"].strip())]
    konu_var = {k["no"]: k["unite"] for k in konular}

    hedef = [q for q in sorular if not q.get("mufredatDurumu") and (a.hepsi or not q.get("section") or not q.get("unitNumber"))]
    gruplar: dict = {}
    for q in hedef:
        u_key = 0 if a.tum_kitap else (q.get("unitNumber") or 0)
        gruplar.setdefault(u_key, []).append(q)
    isler = [(u, g[i : i + PARTI]) for u, g in sorted(gruplar.items()) for i in range(0, len(g), PARTI)]
    print(f"{a.ders}: {len(hedef)}/{len(sorular)} soru, {len(isler)} çağrı", flush=True)
    already_tagged = sum(bool(q.get("mufredatDurumu")) for q in sorular)
    if already_tagged:
        print(f"{already_tagged} müfredat etiketli kayıt normal modda atlandı. "
              "Yeniden denetim için --mufredat-kanitli-dosya --inceleme DOSYA --kitap PDF kullanın.", flush=True)
    if a.kuru:
        return

    kimlik = {str(q["id"]): q for q in sorular}
    sayac = {"bagli": 0, "unite": 0, "dusuk": 0, "gecersiz": 0, "hatali_parti": 0}
    with ThreadPoolExecutor(a.paralel) as ex:
        isler_f = {ex.submit(isle, paket["ders"], konular, p, u or None): (u, p) for u, p in isler}
        for f in as_completed(isler_f):
            u, p = isler_f[f]
            try:
                yanit = f.result()
            except Exception as e:  # noqa: BLE001 - one failed batch must not lose the others
                print(f"  ünite {u}: {e}", file=sys.stderr, flush=True)
                sayac["hatali_parti"] += 1
                continue
            for y in yanit:
                q = kimlik.get(str(y.get("id")))
                no = str(y.get("konu") or "")
                if not q or no not in konu_var:
                    sayac["gecersiz"] += 1
                    continue
                if float(y.get("guven") or 0) < 0.6:
                    sayac["dusuk"] += 1
                    continue
                if not a.tum_kitap and q.get("unitNumber") and konu_var[no] != q["unitNumber"]:
                    sayac["gecersiz"] += 1
                    continue
                if not q.get("unitNumber") or (a.tum_kitap and q.get("unitNumber") != konu_var[no]):
                    q["unitNumber"] = konu_var[no]
                    sayac["unite"] += 1
                q["section"] = no
                sayac["bagli"] += 1
            soru_yolu.write_text(json.dumps(sorular, ensure_ascii=False, indent=2) + "\n")
            print(f"  ünite {u or '?'}: {len(p)} soru işlendi", flush=True)
    print(f"{a.ders}: {json.dumps(sayac, ensure_ascii=False)}", flush=True)


if __name__ == "__main__":
    main()
