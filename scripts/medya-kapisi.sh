#!/bin/sh
# Media & LFS gate for code repos (11 Dec 2026 unified HF persistence):
# - GitHub code repos carry only code, config, docs and directly served UI assets; Git LFS is forbidden.
# - All non-served media (course images, audio, textbooks/exam PDFs, screenshots, reference media) goes to
#   private Hugging Face dataset repositories (`<owner>/ders-gorsel`, `<owner>/ders-ses`, `<owner>/ders-kaynak`,
#   `<owner>/suru-ekranlar`, `<owner>/<proje>-medya`) via `ders_medya_gonder` / `ders_medya_getir`.
#
# Allowed served paths come from `.medya-izinli` in the repo root (one shell glob per line, # comments);
# without that file only `public/*`, `*/public/*`, `assets/*` and `src/assets/*` pass.
#
# Usage: sh scripts/hooks/medya-kapisi.sh [file ...]   (no arguments: staged files)
set -u
UZANTI='\.(mp3|wav|m4a|ogg|opus|aac|flac|mp4|mov|webm|mkv|avi|png|jpe?g|webp|gif|avif|psd|tiff?|pdf)$'

kok=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
izin="$kok/.medya-izinli"

if [ "$#" -gt 0 ]; then
  liste=$(printf '%s\n' "$@")
  dosya_oku() {
    if [ -f "$kok/$1" ]; then
      cat "$kok/$1"
    elif [ -f "$1" ]; then
      cat "$1"
    fi
  }
else
  liste=$(git diff --cached --name-only --diff-filter=ACMR)
  dosya_oku() {
    if git cat-file -e ":$1" 2>/dev/null; then
      git show ":$1"
    fi
  }
fi

izinli() {
  yol=$1
  if [ -f "$izin" ]; then
    while IFS= read -r desen || [ -n "$desen" ]; do
      case $desen in ''|'#'*) continue ;; esac
      # shellcheck disable=SC2254
      case $yol in $desen) return 0 ;; esac
    done < "$izin"
    return 1
  fi
  case $yol in public/*|*/public/*|assets/*|src/assets/*) return 0 ;; esac
  return 1
}

hata=0

# 1. Forbid re-introducing `filter=lfs` in any `.gitattributes` file.
printf '%s\n' "$liste" | grep -E '(^|/)\.gitattributes$' | while IFS= read -r attrf; do
  [ -n "$attrf" ] || continue
  if dosya_oku "$attrf" | grep -Eq '^[[:space:]]*[^#].*filter=lfs'; then
    echo "medya-kapisi: $attrf içinde Git LFS (filter=lfs) kuralı yasaktır (docs/ops/medya-depolari.md). Medya dosyalarını Hugging Face özel dataset depolarına (<owner>/ders-gorsel, ders-ses, ders-kaynak, suru-ekranlar veya <proje>-medya) yönlendir." >&2
    echo x
  fi
done | grep -q x && hata=1

# 2. Forbid staging Git LFS pointer files (`version https://git-lfs.github.com/spec/v1`).
printf '%s\n' "$liste" | while IFS= read -r f; do
  [ -n "$f" ] || continue
  ilk_satir=$(dosya_oku "$f" | sed -n '1p')
  case "$ilk_satir" in
    "version https://git-lfs.github.com/spec/v1"*)
      echo "medya-kapisi: $f bir Git LFS işaretçi dosyasıdır; kod depolarında Git LFS kullanılamaz (docs/ops/medya-depolari.md)." >&2
      echo x
      ;;
  esac
done | grep -q x && hata=1

# 3. Forbid unapproved binary media files in code repos; direct to Hugging Face dataset repos.
printf '%s\n' "$liste" | grep -iE "$UZANTI" | while IFS= read -r f; do
  [ -n "$f" ] || continue
  if ! izinli "$f"; then
    echo "medya-kapisi: $f bir kod deposuna giriyor. Medyayı Hugging Face özel dataset deposuna (<owner>/ders-gorsel, ders-ses, ders-kaynak, suru-ekranlar veya <proje>-medya) ders_medya_gonder ile yükle; uygulama doğrudan sunuyorsa yolunu .medya-izinli dosyasına ekle (docs/ops/medya-depolari.md)." >&2
    echo x
  fi
done | grep -q x && hata=1

exit $hata
