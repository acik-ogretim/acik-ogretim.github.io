#!/bin/sh
# Commit gate for study-room packages (C-0d87e3da):
# When a room manifest under src/data/calisma-odasi/<room>.json is staged, its per-unit packages
# under public/calisma/<uni>/<course>/ must also be staged in the same commit (via npm run calisma:paketle),
# preventing stale unit tabs like 10bf8191.
#
# Usage: sh scripts/calisma-odasi-kapisi.sh [file ...]   (no arguments: git staged files)
# Set CALISMA_KAPISI_UYARI_YALNIZ=1 to warn without failing.
set -u

if [ "$#" -gt 0 ]; then
  liste=$(printf '%s\n' "$@")
else
  liste=$(git diff --cached --name-only --diff-filter=ACMR)
fi

eksik=0
for f in $(printf '%s\n' "$liste" | grep '^src/data/calisma-odasi/.*\.json$' || true); do
  ad=$(basename "$f" .json)
  case "$ad" in
    *--*)
      uni=${ad%%--*}
      ders=${ad#*--}
      ;;
    *)
      uni="ataturk-aof"
      ders="$ad"
      ;;
  esac
  hedef_onek="public/calisma/$uni/$ders/"
  if ! printf '%s\n' "$liste" | grep -q "^${hedef_onek}"; then
    echo "calisma-odasi-kapisi: UYARI: $f değişti ama ${hedef_onek} altındaki ünite paketleri sahnelenmedi. Önce 'npm run calisma:paketle' çalıştırıp ünite paketlerini ekleyin." >&2
    eksik=1
  fi
done

if [ "$eksik" -ne 0 ] && [ "${CALISMA_KAPISI_UYARI_YALNIZ:-0}" != "1" ]; then
  exit 1
fi
exit 0
