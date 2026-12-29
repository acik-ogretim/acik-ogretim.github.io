#!/usr/bin/env python3
"""Audits per-unit study-room packages (public/calisma/<uni>/<course>/unite-NN.json)
for missing transcripts, filtering media by the kapsar unit-coverage rule.

Exit status:
- 0 when every unit covered by a room media with transcript lines also carries transcript lines
  in its unit package, and no undocumented transcriptless media appears.
- 1 when a unit package drops transcript lines present in the room manifest (packaging desync),
  or when a covered unit has empty transcripts without a documented reason.
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import sys
from typing import Any

# Courses whose published room media genuinely has no transcript JSON yet.
# Every entry documents the concrete reason so any unexpected regression fails red.
KNOWN_TRANSCRIPTLESS_REASONS: dict[str, str] = {
    "auzef/ataturk-ilkeleri-ve-inkilap-tarihi-i": (
        "Final video (AwB7GxGKNr4, units 8-14) has no separate timed transcript JSON yet; "
        "vize units 1-7 carry full transcripts."
    ),
    "auzef/cocuk-gelisimi-uygulamalari-ii": (
        "Legacy MP3 audio links on medya.zeki.website without timed transcript JSON yet."
    ),
    "auzef/cocuk-gelisiminde-girisimcilik": (
        "Legacy MP3 audio links on medya.zeki.website without timed transcript JSON yet."
    ),
    "auzef/cocuklukta-beyin-gelisimi": (
        "Legacy MP3 audio links on medya.zeki.website without timed transcript JSON yet."
    ),
    "auzef/erken-cocukluk-doneminde-yabanci-dil-egitimi": (
        "Legacy MP3 audio links on medya.zeki.website without timed transcript JSON yet."
    ),
    "auzef/risk-altinda-bulunan-cocuklar-ve-egitimleri": (
        "Legacy MP3 audio links on medya.zeki.website without timed transcript JSON yet."
    ),
    "auzef/yonetim-ve-liderlik": (
        "Legacy MP3 audio links on medya.zeki.website without timed transcript JSON yet."
    ),
}

UNIT_RANGE_RE = re.compile(r"(?:^|\D)(\d+)\s*[-–—]\s*(\d+)\.\s*Ünite", re.IGNORECASE)


def kapsar(media: dict[str, Any], unit_no: int) -> bool:
    """Matches scripts/calisma-odasi-paketle.mjs kapsar(m, no)."""
    if media.get("unite"):
        return int(media["unite"]) == unit_no
    match = UNIT_RANGE_RE.search(str(media.get("baslik") or ""))
    if not match:
        return True
    return int(match.group(1)) <= unit_no <= int(match.group(2))


def room_manifest_path(room_dir: pathlib.Path, uni: str, course: str) -> pathlib.Path:
    if uni == "ataturk-aof":
        direct = room_dir / f"{course}.json"
        if direct.exists():
            return direct
    return room_dir / f"{uni}--{course}.json"


def audit_unit_transcripts(
    room_dir: pathlib.Path,
    public_dir: pathlib.Path,
    strict_all: bool = False,
) -> dict[str, Any]:
    filled_or_medialess = 0
    uncovered_by_media = 0
    package_desync: list[dict[str, Any]] = []
    unexpected_transcriptless: list[dict[str, Any]] = []
    known_transcriptless: list[dict[str, Any]] = []

    for unit_file in sorted(public_dir.glob("*/*/unite-*.json")):
        pkg = json.loads(unit_file.read_text(encoding="utf-8"))
        pkg_media = pkg.get("medyalar") or []
        line_count = sum(len(m.get("satirlar") or []) for m in pkg_media) + len(pkg.get("dokum") or [])
        uni = unit_file.parent.parent.name
        course = unit_file.parent.name
        try:
            unit_no = int(unit_file.stem.split("-")[1])
        except (IndexError, ValueError):
            continue

        oda_path = room_manifest_path(room_dir, uni, course)
        oda_data = json.loads(oda_path.read_text(encoding="utf-8")) if oda_path.exists() else {}
        oda_media = oda_data.get("medyalar") or oda_data.get("videolar") or []

        if line_count > 0 or not oda_media:
            filled_or_medialess += 1
            continue

        covering = [m for m in oda_media if kapsar(m, unit_no)]
        if not covering:
            uncovered_by_media += 1
            continue

        room_covering_lines = sum(len(m.get("satirlar") or []) for m in covering)
        course_key = f"{uni}/{course}"
        entry = {
            "uni": uni,
            "ders": course,
            "unite": unit_no,
            "paket": f"{course_key}/{unit_file.stem}",
            "kapsayanMedya": len(covering),
            "odaSatir": room_covering_lines,
        }
        if room_covering_lines > 0:
            entry["neden"] = "Room manifest has transcript lines for covering media, but unit package is empty."
            package_desync.append(entry)
        elif not strict_all and course_key in KNOWN_TRANSCRIPTLESS_REASONS:
            entry["neden"] = KNOWN_TRANSCRIPTLESS_REASONS[course_key]
            known_transcriptless.append(entry)
        else:
            entry["neden"] = "Covering media has 0 transcript lines and no documented exemption."
            unexpected_transcriptless.append(entry)

    known_by_course: dict[str, dict[str, Any]] = {}
    for item in known_transcriptless:
        key = f"{item['uni']}/{item['ders']}"
        slot = known_by_course.setdefault(
            key,
            {"ders": key, "uniteler": [], "neden": item["neden"]},
        )
        slot["uniteler"].append(item["unite"])

    ok = len(package_desync) == 0 and len(unexpected_transcriptless) == 0
    return {
        "ok": ok,
        "doluYaDaMedyasiz": filled_or_medialess,
        "kapsamDisi": uncovered_by_media,
        "paketBosHata": len(package_desync),
        "beklenmeyenDokumsuzHata": len(unexpected_transcriptless),
        "bilinenDokumsuzUnite": len(known_transcriptless),
        "hatalar": package_desync + unexpected_transcriptless,
        "bilinenDokumsuzDersler": list(known_by_course.values()),
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Audit per-unit study-room package transcripts.")
    parser.add_argument("mode", nargs="?", choices=["liste"], help="Print detailed empty/exempt rows.")
    parser.add_argument("--root", default=os.environ.get("CALISMA_KOK"), help="Portal repository root.")
    parser.add_argument("--room-dir", default=os.environ.get("CALISMA_PAKET"), help="Room JSON directory.")
    parser.add_argument("--public-dir", default=os.environ.get("CALISMA_PUBLIC_PAKET"), help="public/calisma directory.")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Emit JSON report.")
    parser.add_argument("--strict-all", action="store_true", help="Fail even on documented transcriptless media.")
    args = parser.parse_args(argv)

    repo_root = pathlib.Path(args.root).resolve() if args.root else pathlib.Path(__file__).resolve().parents[1]
    room_dir = pathlib.Path(args.room_dir).resolve() if args.room_dir else repo_root / "src/data/calisma-odasi"
    public_dir = pathlib.Path(args.public_dir).resolve() if args.public_dir else repo_root / "public/calisma"

    report = audit_unit_transcripts(room_dir=room_dir, public_dir=public_dir, strict_all=args.strict_all)
    if args.as_json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0 if report["ok"] else 1

    if args.mode == "liste" or not report["ok"]:
        for err in report["hatalar"]:
            print(f"HATA: {err['paket']} oda_satir={err['odaSatir']} kapsayan={err['kapsayanMedya']} ({err['neden']})")
        if args.mode == "liste":
            for item in report["bilinenDokumsuzDersler"]:
                units = ",".join(str(u) for u in item["uniteler"])
                print(f"BILINEN_DOKUMSUZ: {item['ders']} uniteler=[{units}] neden={item['neden']}")

    print(
        f"paket_bos_hata={report['paketBosHata']} "
        f"beklenmeyen_dokumsuz={report['beklenmeyenDokumsuzHata']} "
        f"bilinen_dokumsuz_unite={report['bilinenDokumsuzUnite']} "
        f"kapsam_disi={report['kapsamDisi']} "
        f"dolu_ya_da_medyasiz={report['doluYaDaMedyasiz']}"
    )
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
