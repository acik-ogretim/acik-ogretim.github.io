// Wiki links: finds concept terms in plain text and wraps them in .co-kavram buttons inside HTML or plain text.
// Matching is on Turkish-lowercased text (same length as the original, so offsets map back) and tolerates suffixes:
// the last two letters of long words are optional, and the match may continue with more letters ("hukuk kuralının" finds "hukuk kuralı").
import type { CalismaKavrami } from "./sema";

export type KavramEslesme = { bas: number; son: number; kavram: number };

const tr = (s: string): string => s.toLocaleLowerCase("tr");
const kacis = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const htmlEsc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const htmlUnesc = (s: string): string =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

function kalip(terim: string): string {
  const kelimeler = tr(terim).split(/\s+/).filter(Boolean);
  // One-word terms match the whole word (plus a plural suffix): "hukuk" must not underline "hukukun" or "hukuki".
  // Phrases tolerate Turkish suffixes on their last word ("hukuk kuralının" finds "hukuk kuralı").
  if (kelimeler.length === 1) return `${kacis(kelimeler[0])}(?:lar|ler)?(?![\\p{L}\\p{N}])`;
  return (
    kelimeler
      .map((w, i) => kacis(i === kelimeler.length - 1 && w.length > 5 ? w.slice(0, w.length - 2) : w))
      .join("\\s+") + "\\p{L}{0,8}(?![\\p{L}\\p{N}])"
  );
}

export type KavramMotoru = { eslestir: (metin: string) => KavramEslesme[] };

export function kavramMotoru(kavramlar: CalismaKavrami[]): KavramMotoru {
  // Every spelling of a concept or name (term plus aliases such as the full name) is matched; longest first, so
  // "Pierre Bourdieu" is underlined as a whole instead of only "Bourdieu".
  const uygun = kavramlar
    .flatMap((k, kavram) => [k.terim, ...(k.takma ?? [])].map((terim) => ({ terim: terim.trim(), kavram })))
    .filter(({ terim }) => terim.length >= 4)
    .sort((a, b) => b.terim.length - a.terim.length);
  if (!uygun.length) return { eslestir: () => [] };
  const birlesik = new RegExp(`(?<![\\p{L}\\p{N}])(?:${uygun.map(({ terim }) => `(${kalip(terim)})`).join("|")})`, "gu");
  return {
    eslestir(metin) {
      const sonuc: KavramEslesme[] = [];
      const kucuk = tr(metin);
      for (const m of kucuk.matchAll(birlesik)) {
        const bulunan = m[0];
        let grupIdx = -1;
        for (let i = 1; i < m.length; i++) {
          if (m[i] !== undefined) {
            grupIdx = i - 1;
            break;
          }
        }
        if (grupIdx >= 0) {
          sonuc.push({ bas: m.index ?? 0, son: (m.index ?? 0) + bulunan.length, kavram: uygun[grupIdx].kavram });
        }
      }
      return sonuc;
    },
  };
}

/**
 * Pure helper that wraps matched concepts in `<button type="button" class="co-kavram" data-k="...">` inside a plain-text string.
 */
export function metinKavramlariniSar(metin: string, motor: KavramMotoru): string {
  if (!metin) return "";
  const goruldu = new Set<number>();
  const eslesmeler = motor
    .eslestir(metin)
    .filter((m) => !goruldu.has(m.kavram) && (goruldu.add(m.kavram), true));
  if (!eslesmeler.length) return htmlEsc(metin);
  let out = "";
  let imlec = 0;
  for (const m of eslesmeler) {
    if (m.bas < imlec) continue;
    out += htmlEsc(metin.slice(imlec, m.bas));
    out += `<button type="button" class="co-kavram" data-k="${m.kavram}">${htmlEsc(metin.slice(m.bas, m.son))}</button>`;
    imlec = m.son;
  }
  out += htmlEsc(metin.slice(imlec));
  return out;
}

const BLOK_ACILIS_RE = /^<(?:p|li|dd|td|blockquote)(?:\s|>)/i;
const ATLA_ACILIS_RE = /^<(?:h[1-6]|dt|button|mark|code|pre|a)(?:\s|>)/i;
const ATLA_KAPANIS_RE = /^<\/(?:h[1-6]|dt|button|mark|code|pre|a)\s*>/i;

/**
 * Pure helper that wraps matched concepts in `<button type="button" class="co-kavram" data-k="...">` inside an HTML string,
 * once per paragraph/list-item/table-cell block, skipping headings and interactive elements.
 * Being deterministic in React's render output prevents re-renders from wiping out concept underlines.
 */
export function htmlKavramlariniSar(html: string, motor: KavramMotoru): string {
  if (!html) return "";
  const parcalar = html.split(/(<[^>]+>)/g);
  let goruldu = new Set<number>();
  let atlaDerinlik = 0;
  let sonuc = "";

  for (let i = 0; i < parcalar.length; i++) {
    const parca = parcalar[i];
    if (!parca) continue;
    if (i % 2 === 1) {
      if (BLOK_ACILIS_RE.test(parca)) {
        goruldu = new Set<number>();
      }
      if (ATLA_ACILIS_RE.test(parca) && !parca.endsWith("/>")) {
        atlaDerinlik++;
      } else if (ATLA_KAPANIS_RE.test(parca)) {
        atlaDerinlik = Math.max(0, atlaDerinlik - 1);
      }
      sonuc += parca;
      continue;
    }

    if (atlaDerinlik > 0) {
      sonuc += parca;
      continue;
    }

    const cozulmus = htmlUnesc(parca);
    const eslesmeler = motor
      .eslestir(cozulmus)
      .filter((m) => !goruldu.has(m.kavram) && (goruldu.add(m.kavram), true));
    if (!eslesmeler.length) {
      sonuc += parca;
      continue;
    }

    let imlec = 0;
    for (const m of eslesmeler) {
      if (m.bas < imlec) continue;
      sonuc += htmlEsc(cozulmus.slice(imlec, m.bas));
      sonuc += `<button type="button" class="co-kavram" data-k="${m.kavram}">${htmlEsc(cozulmus.slice(m.bas, m.son))}</button>`;
      imlec = m.son;
    }
    sonuc += htmlEsc(cozulmus.slice(imlec));
  }

  return sonuc;
}
