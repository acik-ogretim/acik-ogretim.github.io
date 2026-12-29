#!/usr/bin/env python3
"""Fill missing study-room transcripts from the TTS timing files of our own narrations.

Our YouTube short summaries (kisa-ozet) are rendered from the Kisa_Vize/Kisa_Final podcast audio whose
timed transcript lives in auzeff-tui: data/<kurum>/ses/<ders>/<Klasor>/*_zamanlama.json. This script
writes data/calisma-odasi-medya/<ders>/<media id>.json in the same shape as the ATA transcripts
({v, medya, satirlar:[{bas, bit, konusmaci, metin, konu, guven}]}) and sets "dokum" on the media entry,
so scripts/calisma-odasi-paketle.mjs can show it. Entries that already have a transcript are left alone.

    python3 scripts/medya-dokum-zamanlama.py [--auzeff ~/auzeff-tui] [--kuru] [uni--ders ...]
"""
import argparse
import json
import re
import sys
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
MEDYA = KOK / "data" / "calisma-odasi-medya"


def klasor_adi(x: dict) -> str:
    if x["tur"] == "ses":  # e7a79308c07e-unite-01-05-ozel-ozet-podcast -> Unite_01_05_Ozel_Ozet_Podcast
        stem = re.sub(r"^[0-9a-f]{12}-", "", x["id"])
        return "_".join(p.capitalize() for p in stem.split("-"))
    return "Kisa_Final_Podcast" if "final" in (x.get("baslik") or "").lower() else "Kisa_Vize_Podcast"


def konusmacilar(auzeff: Path, kurum: str, ders: str, klasor: str) -> dict:
    """text -> speaker from the script, so each timed line gets its host name."""
    f = auzeff / "data" / kurum / "metin" / ders / f"{klasor}.json"
    if not f.exists():
        return {}
    d = json.loads(f.read_text())
    return {dl["text"].strip(): dl.get("speaker", "") for s in d.get("sequences", []) for dl in s.get("dialogues", [])}


def satirlara(zaman: dict, adlar: dict) -> list:
    return [
        {"bas": round(float(s["bas"]), 3), "bit": round(float(s["bit"]), 3),
         "konusmaci": adlar.get(s["metin"].strip(), ""), "metin": s["metin"].strip(), "konu": None, "guven": 0}
        for s in zaman.get("satirlar", []) if (s.get("metin") or "").strip()
    ]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("secim", nargs="*", help="uni--ders contract stems; default: all non-ATA contracts")
    ap.add_argument("--auzeff", default=str(Path.home() / "auzeff-tui"))
    ap.add_argument("--kuru", action="store_true", help="report only, write nothing")
    a = ap.parse_args()
    auzeff = Path(a.auzeff).expanduser()
    dosyalar = [MEDYA / f"{s}.json" for s in a.secim] if a.secim else sorted(MEDYA.glob("*--*.json"))
    yazilan = eksik = 0
    for f in dosyalar:
        uni, ders = f.stem.split("--")
        sozlesme = json.loads(f.read_text())
        degisti = False
        for x in sozlesme.get("medyalar", []):
            if x.get("dokum") or x.get("parcalar"):
                continue
            klasor = klasor_adi(x)
            zaman = next((z for z in (auzeff / "data" / uni / "ses" / ders / klasor).glob("*_zamanlama.json")), None)
            if not zaman:
                eksik += 1
                print(f"YOK {uni} {ders} {x['id']} ({klasor})")
                continue
            satirlar = satirlara(json.loads(zaman.read_text()), konusmacilar(auzeff, uni, ders, klasor))
            assert satirlar and all(s["bit"] >= s["bas"] for s in satirlar), f"bad timing {zaman}"
            print(f"OK  {uni} {ders} {x['id']}: {len(satirlar)} satır <- {zaman.relative_to(auzeff)}")
            if a.kuru:
                continue
            hedef = MEDYA / ders / f"{x['id']}.json"
            hedef.parent.mkdir(exist_ok=True)
            hedef.write_text(json.dumps({"v": 1, "medya": x["id"], "satirlar": satirlar}, ensure_ascii=False, indent=1) + "\n")
            x["dokum"] = f"medya/{hedef.name}"
            degisti = True
            yazilan += 1
        if degisti:
            f.write_text(json.dumps(sozlesme, ensure_ascii=False, indent=2) + "\n")
    print(f"yazılan {yazilan}, kaynağı olmayan {eksik}", file=sys.stderr)


if __name__ == "__main__":
    main()
