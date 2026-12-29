#!/usr/bin/env python3
"""Adds the book's in-unit questions (unite-ici-sorular.json) to the site.

Usage: python3 scripts/unite-ici-sorular-ekle.py [path/to/unite-ici-sorular.json]
- "test" items: multiple choice, added to data/questions/anadolu-aof/tasarim-uygulamasi-i.json (the question bank) and to the
  "Kendini yokla" section of their topic as a question with an openable answer.
- "bosluk" items: fill in the blank, added to the "Kendini yokla" section of their topic with an openable answer.
- "uygulama" items: open-ended tasks, added to their topic as a ":::acik" block: a self-check list, never a ready answer.
Safe to rerun: an item whose id or question text is already present is skipped.
"""
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSE = "anadolu-aof--tasarim-uygulamasi-i"
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "anadolu-aof-icerik/dersler/GIT411U/kitap/unite-ici-sorular.json"
LETTERS = "ABCDE"

spec = importlib.util.spec_from_file_location("uretici", ROOT / "scripts" / "konu-anlatimi-uret.py")
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)


def blank_text(text: str) -> str:
    return re.sub(r"_{3,}", "........", text)


def append_to_section(body: str, block: str) -> str:
    body = body.rstrip()
    if "### Kendini yokla" in body:
        return body + "\n\n" + block
    return body + "\n\n### Kendini yokla\n" + block


def main() -> None:
    data = json.loads(SOURCE.read_text())
    package = json.loads((ROOT / "src/data/calisma-odasi" / f"{COURSE}.json").read_text())
    topics_by_no = {k["no"]: k["baslik"] for k in package["konular"]}
    notes_path = ROOT / "data/calisma-odasi/anlatim" / f"{COURSE}.json"
    notes = json.loads(notes_path.read_text())
    bank_path = ROOT / "data/questions/anadolu-aof/tasarim-uygulamasi-i.json"
    bank = json.loads(bank_path.read_text())
    known_ids = {q["id"] for q in bank}
    added = {"bank": 0, "yokla": 0, "acik": 0}

    for i, item in enumerate(data.get("test", []), 1):
        unit, section = item["unite"], item["bolum"]
        stem = item["soru"].strip()
        qid = f"git411u-ui{unit}-{i:02d}"
        if qid not in known_ids:
            bank.append(
                {
                    "id": qid,
                    "unitNumber": unit,
                    "section": section,
                    "text": stem,
                    "options": {LETTERS[j]: option for j, option in enumerate(item["secenekler"])},
                    "correctAnswer": LETTERS[item["dogru"]],
                    "explanation": item["aciklama"].strip(),
                    "difficulty": "orta",
                }
            )
            added["bank"] += 1
        if stem not in notes.get(section, ""):
            options = "\n".join(f"- {LETTERS[j]}) {option}" for j, option in enumerate(item["secenekler"]))
            answer = item["secenekler"][item["dogru"]]
            block = f":::yokla\n{stem}\n\n{options}\n---\n**Cevap:** {LETTERS[item['dogru']]}) {answer}\n\n**Açıklama:** {item['aciklama'].strip()}\n:::"
            notes[section] = append_to_section(notes[section], block)
            added["yokla"] += 1

    for item in data.get("bosluk", []):
        section = item["bolum"]
        stem = blank_text(item["soru"]).strip()
        if stem in notes.get(section, ""):
            continue
        block = f":::yokla\n{stem}\n---\n**Cevap:** {item['yanit']}\n\n**Açıklama:** {item['tanim'].strip()}\n:::"
        notes[section] = append_to_section(notes[section], block)
        added["yokla"] += 1

    for item in data.get("uygulama", []):
        section = item["bolum"]
        task = item["metin"].strip()
        if task in notes.get(section, ""):
            continue
        unit = item["unite"]
        topics = {no: title for no, title in topics_by_no.items() if no.count(".") == 2 and int(no.split(".")[0]) <= unit}
        for attempt in range(4):
            try:
                checklist = gen.gen_checklist(task, topics, notes.get(section, ""), f"{section} uygulama")
                break
            except RuntimeError:
                checklist = ""
        if not checklist:
            print(f"{section}: kontrol listesi üretilemedi, atlandı", file=sys.stderr)
            continue
        notes[section] = append_to_section(notes[section], gen.open_block(task, checklist))
        added["acik"] += 1

    notes_path.write_text(json.dumps(notes, ensure_ascii=False, indent=1) + "\n")
    bank_path.write_text(json.dumps(bank, ensure_ascii=False, indent=2) + "\n")
    print("eklenen:", added, "| soru bankası:", len(bank))


if __name__ == "__main__":
    main()
