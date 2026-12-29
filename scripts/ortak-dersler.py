#!/usr/bin/env python3
"""List shared courses across programs and generate synthetic 'ortak' department files.

Modes:
  1. Single program view (legacy):
       python3 scripts/ortak-dersler.py ataturk-aof tekstil-ve-moda-tasarimi [--icerik path/to/auzeff-tui/data/ata-aof]
  2. Institution summary of shared courses (default threshold: 6+ programs):
       python3 scripts/ortak-dersler.py [uni] [--esik 6] [--auzef-kimlik path]
  3. Generate data/courses/<uni>/ortak.json and register 'ortak' in data/universities.json:
       python3 scripts/ortak-dersler.py --uret [--esik 6] [--auzef-kimlik path]
"""
from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES_DIR = ROOT / "data" / "courses"
QUESTIONS_DIR = ROOT / "data" / "questions"
UNIS_FILE = ROOT / "data" / "universities.json"
DEFAULT_AUZEF_KIMLIK = ROOT.parent / "acik-ogretim-mcp" / "data" / "eslesme" / "auzef-ders-kimligi.json"
FALLBACK_AUZEF_KIMLIK = Path("/home/ubuntu/acik-ogretim-mcp/data/eslesme/auzef-ders-kimligi.json")

POOL_CATEGORIES = {"secmeli", "alan-disi-secmeli"}
ORTAK_ID = "ortak"


def load_auzef_map(custom_path: str | None = None) -> dict[str, str]:
    """Return member_course_id -> canonical_course_id mapping for AUZEF."""
    candidates = [Path(custom_path)] if custom_path else [DEFAULT_AUZEF_KIMLIK, FALLBACK_AUZEF_KIMLIK]
    for p in candidates:
        if p.exists():
            data = json.loads(p.read_text(encoding="utf-8"))
            mapping: dict[str, str] = {}
            for g in data.get("gruplar", []):
                kanonik = g["kanonik"]
                for uye in g.get("uyeler", []):
                    mapping[uye] = kanonik
            return mapping
    # Fallback when sibling repo is absent: read existing aliases from auzef/ortak.json if present
    ortak_file = COURSES_DIR / "auzef" / f"{ORTAK_ID}.json"
    if ortak_file.exists():
        mapping = {}
        for c in json.loads(ortak_file.read_text(encoding="utf-8")):
            mapping[c["id"]] = c["id"]
            for alias in c.get("aliases", []):
                mapping[alias] = c["id"]
        return mapping
    return {}


def course_group_key(uni_id: str, course: dict, auzef_map: dict[str, str]) -> str:
    """Return the institution-specific identity key used to match shared courses across programs."""
    cid = (course.get("id") or "").strip()
    code = (course.get("code") or "").strip()
    auto = (course.get("automationId") or "").strip()
    if uni_id == "ataturk-aof":
        return auto or cid
    if uni_id == "anadolu-aof":
        # Official Anadolu course code equals automationId except on foreign-language rows that carry numeric sub-IDs.
        return code or auto or cid
    if uni_id == "auzef":
        return auzef_map.get(cid, cid)
    return code or auto or cid


def collect_shared_courses(uni: dict, threshold: int, auzef_map: dict[str, str]) -> list[dict]:
    """Collect courses appearing in >= threshold non-ortak departments of a university."""
    uni_id = uni["id"]
    uni_dir = COURSES_DIR / uni_id
    groups: dict[str, list[tuple[str, dict]]] = defaultdict(list)

    for dept in uni.get("departments", []):
        dept_id = dept["id"]
        if dept_id == ORTAK_ID:
            continue
        f = uni_dir / f"{dept_id}.json"
        if not f.exists():
            continue
        for c in json.loads(f.read_text(encoding="utf-8")):
            key = course_group_key(uni_id, c, auzef_map)
            if key:
                groups[key].append((dept_id, c))

    shared: list[dict] = []
    for key, entries in groups.items():
        dept_ids = sorted({d for d, _ in entries})
        if len(dept_ids) < threshold:
            continue

        id_counts = Counter(c["id"].strip() for _, c in entries if c.get("id"))
        if uni_id == "auzef" and key in id_counts:
            canonical_id = key
        else:
            canonical_id = sorted(id_counts.items(), key=lambda kv: (-kv[1], len(kv[0]), kv[0]))[0][0]

        aliases = sorted(cid for cid in id_counts if cid != canonical_id)
        canonical_rows = [c for _, c in entries if c.get("id") == canonical_id] or [c for _, c in entries]

        names = Counter((c.get("name") or "").strip() for c in canonical_rows if (c.get("name") or "").strip())
        name = names.most_common(1)[0][0]

        codes = Counter((c.get("code") or "").strip() for _, c in entries if (c.get("code") or "").strip())
        code = codes.most_common(1)[0][0] if codes else ""

        autos = Counter(
            (c.get("automationId") or "").strip() for _, c in entries if (c.get("automationId") or "").strip()
        )
        if uni_id == "anadolu-aof" and code:
            automation_id = code if code in autos or not autos else autos.most_common(1)[0][0]
        else:
            automation_id = autos.most_common(1)[0][0] if autos else ""

        # Prefer semester from non-elective-pool rows when available so pool defaults (semester 1) do not skew it.
        non_pool_sems = Counter(
            int(c.get("semester") or 1)
            for _, c in entries
            if (c.get("kategori") or "") not in POOL_CATEGORIES and c.get("semester")
        )
        all_sems = Counter(int(c.get("semester") or 1) for _, c in entries if c.get("semester"))
        sem_counter = non_pool_sems or all_sems
        semester = sorted(sem_counter.items(), key=lambda kv: (-kv[1], kv[0]))[0][0] if sem_counter else 1

        # Category: keep elective pool category only when a majority of programs list it as a pool course.
        kat_counts = Counter((c.get("kategori") or "").strip() for _, c in entries)
        pool_total = sum(kat_counts[k] for k in POOL_CATEGORIES)
        kategori: str | None = None
        if pool_total > len(entries) / 2:
            kategori = "alan-disi-secmeli" if kat_counts["alan-disi-secmeli"] >= kat_counts["secmeli"] else "secmeli"
        elif kat_counts["zorunlu"] > 0:
            kategori = "zorunlu"

        unit_counts = Counter(int(c["unitCount"]) for _, c in entries if c.get("unitCount"))

        record: dict = {
            "id": canonical_id,
            "code": code,
            "name": name,
            "semester": semester,
            "universityId": uni_id,
            "departmentId": ORTAK_ID,
            "automationId": automation_id,
        }
        if unit_counts:
            record["unitCount"] = unit_counts.most_common(1)[0][0]
        if kategori:
            record["kategori"] = kategori
        if aliases:
            record["aliases"] = aliases

        shared.append(
            {
                "key": key,
                "deptCount": len(dept_ids),
                "departments": dept_ids,
                "record": record,
            }
        )

    shared.sort(key=lambda x: (-x["deptCount"], x["record"]["semester"], x["record"]["name"]))
    return shared


def legacy_program_view(uni_id: str, bolum: str, icerik: str | None) -> None:
    uni_dir = COURSES_DIR / uni_id
    by_auto: dict[str, list[str]] = defaultdict(list)
    for f in sorted(uni_dir.glob("*.json")):
        if f.stem == ORTAK_ID:
            continue
        for c in json.loads(f.read_text(encoding="utf-8")):
            if c.get("automationId"):
                by_auto[c["automationId"]].append(f.stem)

    icerik_slugs: set[str] = set()
    if icerik:
        k = Path(icerik)
        icerik_slugs = {d.name for d in k.iterdir() if d.is_dir()}
        if (k / "metin").exists():
            icerik_slugs |= {d.name for d in (k / "metin").iterdir() if d.is_dir()}

    hedef = json.loads((uni_dir / f"{bolum}.json").read_text(encoding="utf-8"))
    for c in sorted(hedef, key=lambda x: (x["semester"], x["code"])):
        diger = sorted(set(by_auto.get(c.get("automationId", ""), [])) - {bolum})
        var = "İÇERİK VAR" if c["id"] in icerik_slugs else ""
        print(
            f'{c["semester"]}. dönem | {c["code"]:8} | {c["name"]:40} '
            f'| id {c.get("automationId", "-"):6} | {var:10} | ortak: {", ".join(diger) or "-"}'
        )


def ensure_ortak_department(uni: dict) -> None:
    depts = uni.get("departments", [])
    ortak_entry = {
        "id": ORTAK_ID,
        "name": "Ortak Dersler",
        "shortName": "ORTAK",
        "code": ORTAK_ID,
        "degree": "ortak",
        "duration": 8,
        "active": true_bool(),
    }
    existing_idx = next((i for i, d in enumerate(depts) if d.get("id") == ORTAK_ID), None)
    if existing_idx is not None:
        merged = {**depts[existing_idx], **ortak_entry}
        depts.pop(existing_idx)
        depts.insert(0, merged)
    else:
        depts.insert(0, ortak_entry)
    uni["departments"] = depts


def true_bool() -> bool:
    return True


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("uni", nargs="?", default=None, help="University id (e.g. anadolu-aof, ataturk-aof, auzef)")
    p.add_argument("bolum", nargs="?", default=None, help="Optional program slug for single-program view")
    p.add_argument("--icerik", default=None, help="Root of produced course folders, e.g. auzeff-tui/data/ata-aof")
    p.add_argument("--esik", type=int, default=6, help="Minimum program count for shared courses (default: 6)")
    p.add_argument("--auzef-kimlik", default=None, help="Path to auzef-ders-kimligi.json")
    p.add_argument("--uret", action="store_true", help="Write data/courses/<uni>/ortak.json and update universities.json")
    args = p.parse_args()

    if args.uni and args.bolum:
        legacy_program_view(args.uni, args.bolum, args.icerik)
        return

    unis = json.loads(UNIS_FILE.read_text(encoding="utf-8"))
    auzef_map = load_auzef_map(args.auzef_kimlik)

    target_unis = [
        u for u in unis
        if not u["id"].startswith("test-") and (args.uni is None or u["id"] == args.uni)
    ]

    for u in target_unis:
        uid = u["id"]
        real_prog_count = sum(1 for d in u.get("departments", []) if d.get("id") != ORTAK_ID)
        shared = collect_shared_courses(u, args.esik, auzef_map)
        print(f"\n=== {uid} ({real_prog_count} program, eşik {args.esik}+: {len(shared)} ortak ders) ===")
        for item in shared[:20]:
            r = item["record"]
            alias_note = f" (+{len(r['aliases'])} takma kimlik)" if r.get("aliases") else ""
            kat_note = r.get("kategori", "-")
            print(
                f"  {item['deptCount']:2d} bölüm | {r['semester']}. dönem | {r['code'] or '-':9s} "
                f"| auto={r['automationId'] or '-':8s} | {kat_note:17s} | {r['id']}{alias_note} ({r['name']})"
            )
        if len(shared) > 20:
            print(f"  ... ve {len(shared) - 20} ortak ders daha")

        if args.uret and shared:
            out_records = [
                x["record"]
                for x in sorted(shared, key=lambda x: (x["record"]["semester"], x["record"]["name"], x["record"]["id"]))
            ]
            out_file = COURSES_DIR / uid / f"{ORTAK_ID}.json"
            out_file.parent.mkdir(parents=True, exist_ok=True)
            out_file.write_text(json.dumps(out_records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            ensure_ortak_department(u)
            print(f"  -> yazıldı: {out_file.relative_to(ROOT)} ({len(out_records)} ders)")

    if args.uret:
        UNIS_FILE.write_text(json.dumps(unis, ensure_ascii=False, indent=4) + "\n", encoding="utf-8")
        print(f"\nGüncellendi: {UNIS_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
