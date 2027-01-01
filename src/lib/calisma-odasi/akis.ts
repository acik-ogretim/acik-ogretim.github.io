// "Konu konu" akışı için saf mantık: anlatım HTML'i, kitaptan dayanak paragrafı, zayıf konular, arama, yazdırma.
// DOM bağlama: src/scripts/calisma-odasi.ts. Testler: calisma-odasi.test.ts.
import { escape } from "he";
import { Marked } from "marked";
import type { CalismaKavrami, CalismaKonu } from "./sema";

export type AkisSoru = {
  id: string;
  no: number;
  text: string;
  options: Record<string, string>;
  answer: string;
  explanation: string;
  sinav?: string;
  sinavlar?: string;
  konu?: string;
};
export type CevapKaydi = Record<string, { secim: string | null; dogru: boolean }>;

const tr = (s: string): string => s.toLocaleLowerCase("tr");
const govdeler = (s: string): Set<string> => new Set((tr(s).match(/[\p{L}\p{N}]{4,}/gu) ?? []).map((w) => w.slice(0, 5)));

/** Çalışma malzemesi: özet, temel noktalar, sebep-sonuç, örnekler, benzetmeler. Boş bölüm hiç yazılmaz. "Üzerine düşün" ayrı basılır. */
export function anlatimHtml(k: CalismaKonu): string {
  const c = k.calisma;
  if (!c) return "";
  const liste = (baslik: string, x: string[] | undefined): string =>
    x?.length ? `<h4 class="co-alt-baslik">${baslik}</h4><ul class="co-noktalar">${x.map((m) => `<li>${inline(m)}</li>`).join("")}</ul>` : "";
  const sebep = c.sebepSonuclar?.length
    ? `<h4 class="co-alt-baslik">Sebep ve sonuç</h4><ul class="co-noktalar">${c.sebepSonuclar.map((x) => `<li><b>Sebep:</b> ${inline(x.sebep)} <b>Sonuç:</b> ${inline(x.sonuc)}</li>`).join("")}</ul>`
    : "";
  return (c.ozet ? `<p class="co-ozet">${inline(c.ozet)}</p>` : "") + liste("Temel noktalar", c.temelNoktalar) + sebep + liste("Örnekler", c.ornekler) + liste("Benzetmeler", c.benzetmeler);
}
/** Generated topic explanations (Markdown) to HTML with marked. Raw HTML and images stay text; reference links use the checked web renderer.
 * Headings become the block's subheadings. */
const anlatimMarked = new Marked({
  gfm: true,
  renderer: {
    html({ text }) {
      return escape(text);
    },
    heading({ tokens }) {
      return `<h4 class="co-ak-h">${this.parser.parseInline(tokens)}</h4>`;
    },
    list(token) {
      const etiket = token.ordered ? "ol" : "ul";
      return `<${etiket} class="co-ak-liste">${token.items.map((x) => this.listitem(x)).join("")}</${etiket}>`;
    },
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      // Course sources can link to references, but may not inject raw HTML or non-web schemes.
      const url = String(href ?? "").trim();
      if (/^https?:\/\//i.test(url)) {
        try {
          const parsed = new URL(url);
          if (!parsed.hostname || parsed.username || parsed.password) return label;
          return `<a href="${escape(parsed.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
        } catch { return label; }
      }
      if (/^(?:#[\w.-]+|\/(?!\/)[^\\]*)$/u.test(url)) {
        return `<a href="${escape(url)}">${label}</a>`;
      }
      return label;
    },
    image({ text }) {
      return escape(text);
    },
  },
});
/** Block kinds inside generated Markdown, all rendered as native elements (keyboard friendly, no raw HTML from the source):
 * ":::yokla" question, "---", answer: the answer opens on "Cevabı göster".
 * ":::acik" open-ended question, "---", yes/no self-check items ("- text [3.1.7]"): no ready answer, tick boxes saved by the page script,
 *   the optional trailing topic number becomes a "Konuya dön" button.
 * ":::cevaplar" (no "---"): all answers of a section behind one "Cevapları göster". */
const BLOCK = /^:::(yokla|acik|cevaplar)\n([\s\S]*?)\n(?:---\n([\s\S]*?)\n)?:::[ \t]*$/gm;
const TOPIC_NO = /^\d+(?:\.\d+)*$/;
const hashText = (s: string): string => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
// "19. yüzyıl" at the start of a line is a sentence, not item 19 of a list: keep the number as text.
export const keepOrdinals = (s: string): string => s.replace(/^([ \t>]*\d+)\. (?=\p{Ll}|Yüzyıl)/gmu, "$1\\. ");

const inline = (s: string): string => anlatimMarked.parseInline(s, { async: false }) as string;
const block = (s: string): string => anlatimMarked.parse(keepOrdinals(s.trim()), { async: false });

function checklistHtml(question: string, items: string): string {
  const id = hashText(question);
  const lis = items
    .split("\n")
    .map((line) => line.replace(/^-\s*(\[[ xX]\]\s*)?/, "").trim())
    .filter(Boolean)
    .map((line, i) => {
      const ref = line.match(/\s*\[(\d+(?:\.\d+)*)\]\s*$/);
      const text = ref ? line.slice(0, ref.index).trim() : line;
      const no = ref && TOPIC_NO.test(ref[1]) ? ref[1] : "";
      const key = `${id}-${i}`;
      const go = no ? ` <button type="button" class="co-kontrol-git" data-konu-git="${no}" aria-label="${escape(no)} numaralı konuya dön">Konuya dön (${no})</button>` : "";
      return `<li class="co-kontrol-madde"><label><input type="checkbox" data-kontrol="${key}"><span>${inline(text)}</span></label>${go}</li>`;
    })
    .join("");
  return `<div class="co-acik"><div class="co-acik-soru">${block(question)}</div><div class="co-kontrol" role="group" aria-label="Cevabını kontrol et"><h5 class="co-kontrol-baslik">Cevabını kontrol et</h5><ul class="co-kontrol-liste">${lis}</ul></div></div>`;
}

export const mdHtml = (md: string): string => {
  const boxes: string[] = [];
  const body = md.replace(BLOCK, (_, kind: string, first: string, second?: string) => {
    if (kind === "acik") boxes.push(checklistHtml(first, second ?? ""));
    else if (kind === "cevaplar")
      boxes.push(`<details class="co-yokla co-cevaplar"><summary><span class="co-yokla-soru">Cevaplar</span><span class="co-yokla-ac">Cevapları göster</span></summary><div class="co-yokla-cevap">${block(first)}</div></details>`);
    else
      boxes.push(
        `<details class="co-yokla"><summary><span class="co-yokla-soru">${block(first)}</span><span class="co-yokla-ac">Cevabı göster</span></summary><div class="co-yokla-cevap">${block(second ?? "")}</div></details>`,
      );
    return `\n\nYOKLAKUTU${boxes.length - 1}X\n\n`;
  });
  return anlatimMarked.parse(keepOrdinals(body), { async: false }).replace(/<p>YOKLAKUTU(\d+)X<\/p>/g, (_, i: string) => boxes[Number(i)]);
};

export const dusunHtml = (k: CalismaKonu): string =>
  k.calisma?.tartismaSorulari?.length
    ? `<h4 class="co-alt-baslik">Üzerine düşün</h4><ul class="co-noktalar">${k.calisma.tartismaSorulari.map((m) => `<li>${inline(m)}</li>`).join("")}</ul>`
    : "";

/** Kitap metninden soruya en çok dayanak olan paragraf (ortak gövde sayısı en az 3); yoksa null. */
export function kitaptaParagraf(metin: string, soru: Pick<AkisSoru, "text" | "options" | "answer">): string | null {
  const sorgu = govdeler(`${soru.text} ${soru.options[soru.answer] ?? ""}`);
  if (sorgu.size < 3) return null;
  let en: string | null = null;
  let puan = 2;
  for (const par of metin.split("\n")) {
    const p = par.trim();
    if (p.length < 40) continue;
    const g = govdeler(p);
    let n = 0;
    for (const s of sorgu) if (g.has(s)) n++;
    if (n > puan) {
      puan = n;
      en = p;
    }
  }
  if (!en) return null;
  return en.length > 700 ? `${en.slice(0, 697).replace(/\s+\S*$/, "")}...` : en;
}

/** Soru kimliklerini konuya göre toplar. Bölüm tam konu numarası ya da alt bölümüdür (1.3.9 -> 1.3). */
export function sorulariKonuyaDagit(sorular: AkisSoru[], konuNolari: string[]): Map<string, AkisSoru[]> {
  const harita = new Map<string, AkisSoru[]>(konuNolari.map((n) => [n, []]));
  for (const q of sorular) {
    let b = q.konu ?? "";
    while (b) {
      const l = harita.get(b);
      if (l) {
        l.push(q);
        break;
      }
      b = b.includes(".") ? b.slice(0, b.lastIndexOf(".")) : "";
    }
  }
  return harita;
}

export type KonuDurumu = { no: string; toplam: number; cozulen: number; dogru: number; yanlis: number };
export function konuDurumu(no: string, sorular: AkisSoru[], cevaplar: CevapKaydi): KonuDurumu {
  let cozulen = 0;
  let dogru = 0;
  for (const q of sorular) {
    const c = cevaplar[q.id];
    if (!c) continue;
    cozulen++;
    if (c.dogru) dogru++;
  }
  return { no, toplam: sorular.length, cozulen, dogru, yanlis: cozulen - dogru };
}

/** Yanlış yapılan ya da hiç çözülmeyen konular: önce yanlışı çok olan, sonra sorusu çok olan. */
export function zayifKonular(durumlar: KonuDurumu[]): KonuDurumu[] {
  return durumlar
    .filter((d) => d.toplam > 0 && (d.yanlis > 0 || d.cozulen === 0))
    .sort((a, b) => b.yanlis - a.yanlis || b.toplam - a.toplam || a.no.localeCompare(b.no, "tr", { numeric: true }));
}

export type AramaSonucu = { tur: "konu" | "kavram" | "soru"; konu: string; metin: string; id?: string };
export function aramaYap(konular: CalismaKonu[], kavramlar: CalismaKavrami[], sorular: AkisSoru[], sorgu: string, sinir = 40): AramaSonucu[] {
  const q = tr(sorgu.trim());
  if (q.length < 2) return [];
  const sonuc: AramaSonucu[] = [];
  const ekle = (r: AramaSonucu): void => void (sonuc.length < sinir && sonuc.push(r));
  for (const k of konular) if (tr(`${k.no} ${k.baslik}`).includes(q)) ekle({ tur: "konu", konu: k.no, metin: k.baslik });
  for (const v of kavramlar) if (tr(v.terim).includes(q)) ekle({ tur: "kavram", konu: v.konu, metin: v.terim });
  for (const s of sorular) {
    if (!s.konu || !tr(s.text).includes(q)) continue;
    ekle({ tur: "soru", konu: s.konu, metin: s.text.length > 110 ? `${s.text.slice(0, 107)}...` : s.text, id: s.id });
  }
  return sonuc;
}

/** A summary never stands in for the topic body (or vice versa). */
export function dersAnlatimiHtml(k: CalismaKonu): string {
  const duz = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim();
  const ozet = duz(k.calisma?.ozet);
  if (duz(k.anlatim) && duz(k.anlatim) !== ozet) return mdHtml(k.anlatim!);
  if (!duz(k.metin) || duz(k.metin) === ozet) return "";
  return k.metin.split("\n").filter((s) => s.trim()).map((s) => `<p>${inline(s)}</p>`).join("");
}

export function konuOzetiHtml(k: CalismaKonu): string {
  return anlatimHtml(k) + dusunHtml(k);
}

/** Ünite çalışma kâğıdı: konu konu anlatım, kavramlar, sorular; cevap anahtarı sonda. */
export function uniteBaskiHtml(unite: number, baslik: string, konular: CalismaKonu[], kavramlar: CalismaKavrami[], sorular: Map<string, AkisSoru[]>, bolum: "anlatim" | "ozet" = "ozet"): string {
  let sayac = 0;
  const anahtar: { n: number; cevap: string; aciklama: string }[] = [];
  const govde = konular
    .map((k) => {
      const kav = kavramlar.filter((v) => v.konu === k.no);
      const sor = sorular.get(k.no) ?? [];
      const icerik = bolum === "anlatim" ? dersAnlatimiHtml(k) : konuOzetiHtml(k);
      // Same-origin topic images; new content-addressed media remains on the same host.
      const gorsel = k.gorsel && (/^\/calisma\/[a-z0-9-]+\/[a-z0-9-]+\/gorsel\/[a-z0-9.-]+\.(?:webp|png|jpe?g)$/i.test(k.gorsel) ||
        /^\/medya\/gorsel\/[a-f0-9]{64}\.webp$/.test(k.gorsel))
        ? `<figure class="co-baski-gorsel"><img src="${escape(k.gorsel)}" alt="${escape(k.baslik)}"><figcaption>${escape(k.baslik)}</figcaption></figure>`
        : "";
      return (
        `<section class="co-baski-konu"><h2><span>${escape(k.goster ?? k.no)}</span> ${escape(k.baslik)}</h2>` +
        gorsel +
        icerik +
        (kav.length ? `<h4 class="co-alt-baslik">Kavramlar</h4><dl class="co-tanimlar">${kav.map((v) => `<div><dt>${escape(v.terim)}</dt><dd>${escape(v.tanim)}</dd></div>`).join("")}</dl>` : "") +
        (sor.length
          ? `<h4 class="co-alt-baslik">Çıkmış sorular</h4>` +
            sor
              .map((q) => {
                const n = ++sayac;
                anahtar.push({ n, cevap: q.answer, aciklama: q.explanation });
                return `<div class="co-baski-soru"><p><b>${n}.</b> ${escape(q.text)}</p><ul class="co-baski-secenekler">${Object.entries(q.options).map(([key, o]) => `<li><b class="co-baski-secenek-key">${escape(key)})</b><span>${escape(o)}</span></li>`).join("")}</ul></div>`;
              })
              .join("")
          : "") +
        `</section>`
      );
    })
    .join("");
  const anahtarHtml = anahtar.length
    ? `<section class="co-baski-anahtar"><h2>Cevap anahtarı</h2><ol class="co-baski-cevaplar">${anahtar.map((a) => `<li><b>${a.n}. ${escape(a.cevap)}</b>${a.aciklama ? ` ${escape(a.aciklama)}` : ""}</li>`).join("")}</ol></section>`
    : "";
  return `<h1>Ünite ${unite}${baslik ? `: ${escape(baslik)}` : ""}</h1>${govde}${anahtarHtml}`;
}
