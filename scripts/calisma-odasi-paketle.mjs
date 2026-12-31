// Çalışma odası paketi (docs/konu-anlatimi.md, "Çalışma odası prototipi").
// Ders kitabının bütün üniteleri, kendi vize ve final özet videolarımızın zaman kodlu dökümü, konu başına çalışma malzemesi
// (kitap/etkinlik) ve çıkmış soru kimliklerini tek dosyada toplar: src/data/calisma-odasi/<ders>.json.
// CI bağımlılığı değildir: dosyalar commit'lenir, sayfa yalnız bunları okur. Yeniden üretmek için:
//   node scripts/calisma-odasi-paketle.mjs [ders ...]
// Ortam: KITAP_DIZINI (varsayılan ../ders-kitaplari), DOKUM_DIZINI (varsayılan ../auzeff-tui/data/ata-aof/yayin/dokum).
// Node 22.18 ve üstü gerekir (TypeScript modüllerini doğrudan çalıştırır).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { decode } from "he";
import { konuyaEsle as hizalaKonu } from "./lib/konu-esle.mjs";
import { writtenTopic } from "./lib/konu-anlatimi-kaynak.mjs";
import { soruTanitiminiTemizle } from "../src/lib/soru-tanitimi.ts";

const kok = resolve(import.meta.dirname, "..");

// Book PDFs print unit headings in capitals ("DİL TÜRLERİ"); show them in title case. Turkish casing
// only when a Turkish capital is present, so foreign courses keep English rules (8 Dec 2026).
const KUCUK_TR = new Set(["ve", "ile", "ya", "da", "de", "veya", "ki", "mi"]);
const KUCUK_EN = new Set(["a", "an", "and", "the", "of", "in", "on", "for", "to", "with", "or", "at", "by"]);
export function buyukHarfiDuzelt(metin) {
  if (!metin || /\p{Ll}/u.test(metin)) return metin;
  const tr = /[ÇĞİÖŞÜ]/u.test(metin);
  const yer = tr ? "tr-TR" : "en-US";
  const kucuk = tr ? KUCUK_TR : KUCUK_EN;
  return metin.toLocaleLowerCase(yer).replace(/\p{L}+/gu, (w, i, s) =>
    s[i - 1] === "’" || s[i - 1] === "'" || (i > 0 && kucuk.has(w)) ? w : w[0].toLocaleUpperCase(yer) + w.slice(1),
  );
}
export const topicDisplayTitle = (title) => buyukHarfiDuzelt(title.replace(/^\d+\.\d+(?:\.\d+)*\.?\s+(?=\S)/, ""));
const kitapKok = resolve(kok, process.env.KITAP_DIZINI ?? "../ders-kitaplari");
const cikti = process.env.CALISMA_CIKTI ? resolve(kok, process.env.CALISMA_CIKTI) : join(kok, "src", "data", "calisma-odasi");
const TUM_UNIVERSITELER = ["ataturk-aof", "anadolu-aof", "auzef"];
// Default university when course arguments are passed is ATA AÖF; with no arguments or CALISMA_UNI=all, all three pack.
let UNI = "ataturk-aof";
function varsayilanDokumKoku(uni) {
  if (process.env.DOKUM_DIZINI) return resolve(kok, process.env.DOKUM_DIZINI);
  const kurum = uni === "ataturk-aof" ? "ata-aof" : uni;
  const aday1 = resolve(kok, `../auzeff-tui/data/${kurum}/yayin/dokum`);
  if (existsSync(aday1)) return aday1;
  const aday2 = resolve(kok, `../../auzeff-tui/data/${kurum}/yayin/dokum`);
  return existsSync(aday2) ? aday2 : aday1;
}
let dokumKok = varsayilanDokumKoku(UNI);
// Per-course extra data (anlatim, gorsel, adlar) is named like the package: "<ders>" for ATA AÖF, "<uni>--<ders>" for
// the other universities, so an ATA file with the same course id is never read for another university.
const ekKok = process.env.CALISMA_EK_DIZINI ? resolve(kok, process.env.CALISMA_EK_DIZINI) : join(kok, "data", "calisma-odasi");
const ekVeriYolu = (tur, ders) => join(ekKok, tur, `${UNI === "ataturk-aof" ? ders : `${UNI}--${ders}`}.json`);
const RED_ANLATIM_RE =
  /^\s*(?:verilen|sağlanan|paylaşılan|bu görevi?|mevcut\s+(?:girdi|kaynak))[^\n]{0,260}(?:mümkün değildir|yerine getirileme|tamamlanamama|oluşturulamama|hazırlanamama|bulunmamakta|bulunmadığı|bulunmuyor|yeterli değildir|eksiksiz\s+öğrenebileceği)/i;
const videoKaynak = JSON.parse(readFileSync(join(kok, "src", "data", "youtube-videolar.json"), "utf8"));
const videoKaydi = videoKaynak.dersler ?? {};
const calismaDisi = videoKaynak.calismaDisi ?? {};
const yayinDisi = JSON.parse(readFileSync(join(kok, "src", "data", "youtube-yayin-disi.json"), "utf8"));

function dislananVideo(uni, ders, id) {
  const key = `${uni}/${ders}`;
  const ids = [...(yayinDisi[key] ?? []), ...(calismaDisi[key] ?? [])];
  return Boolean(id) && Array.isArray(ids) && ids.includes(id);
}

function calismaMedyasiniAyikla(veri, uni, ders) {
  const kalan = (veri.medyalar ?? []).filter((m) => m.tur !== "youtube" || !dislananVideo(uni, ders, m.kaynak));
  const eski = Array.isArray(veri.videolar)
    ? veri.videolar.filter((v) => !dislananVideo(uni, ders, v.yt))
    : null;
  const degisti = kalan.length !== (veri.medyalar ?? []).length
    || (eski !== null && eski.length !== veri.videolar.length);
  if (degisti) {
    veri.medyalar = kalan;
    if (eski !== null) veri.videolar = eski;
  }
  return degisti;
}
let DERSLER = [];
const TUR_ADLARI = { "kisa-ozet": "Kısa özet", "uzun-anlatim": "Uzun anlatım", "soru-cozum": "Soru çözümü", diger: "Video" };
const turBul = (baslik, ad = "") => (/soru/i.test(baslik + ad) ? "soru-cozum" : /uzun/i.test(baslik + ad) ? "uzun-anlatim" : /özet|ozet|vize|kisa/i.test(baslik + ad) ? "kisa-ozet" : "diger");
// Last unit packed: the whole book for every university. ATA rooms stopped at the vize range (1-7) until 22 Dec 2026, so
// units 8-14 and the transcripts of the finals never showed. Override with CALISMA_SON_UNITE.
const SON_UNITE = Number(process.env.CALISMA_SON_UNITE ?? 99);
function uniAyarla(uni) {
  UNI = uni;
  dokumKok = varsayilanDokumKoku(uni);
  const videolu = Object.keys(videoKaydi).filter((k) => k.startsWith(`${uni}/`)).map((k) => k.split("/")[1]);
  const mevcutOdalar = existsSync(cikti)
    ? readdirSync(cikti)
        .filter((f) => f.endsWith(".json"))
        .flatMap((f) => {
          const ad = f.slice(0, -5);
          if (uni === "ataturk-aof") return ad.includes("--") ? [] : [ad];
          return ad.startsWith(`${uni}--`) ? [ad.slice(uni.length + 2)] : [];
        })
    : [];
  DERSLER = [...new Set([...videolu, ...mevcutOdalar])];
}
uniAyarla(process.env.CALISMA_UNI && !["all", "tumu"].includes(process.env.CALISMA_UNI) ? process.env.CALISMA_UNI.split(",")[0].trim() : "ataturk-aof");
// A media belongs to a unit when its unite field matches, or its title range "(6-10. Ünite)" covers it,
// so a final summary never shows on a vize unit (6 Dec 2026).
import { acikSahipliVideoDokumu } from "./lib/acik-video-dokumu.mjs";
import { medyaUniteyiKapsar as kapsar } from "../src/lib/calisma-odasi/sema.ts";
export { kapsar };
// Transcript lines are matched only with topics of the units the media covers: lines of a final (8-14) must not land on
// vize topics, where the unit filter would then hide them.
export function adayKonular(medya, konular) {
  const kapsanan = konular.filter((k) => kapsar(medya, k.unite));
  return kapsanan.length ? kapsanan : konular;
}

const parcala = await import("../src/lib/konu/parcala.ts");
const { calismaCoz } = await import("../src/lib/konu/calisma.ts");
const { toPlainText } = await import("./utils/clean-html.ts");

const publicCikti = process.env.CALISMA_PUBLIC_CIKTI
  ? resolve(kok, process.env.CALISMA_PUBLIC_CIKTI)
  : process.env.CALISMA_CIKTI
    ? join(cikti, "calisma")
    : join(kok, "public", "calisma");

const SINAV_ETIKET = { vize: "Vize", final: "Final", butunleme: "Bütünleme", "tek-ders": "Tek Ders", "yaz-okulu": "Yaz Okulu", "uc-ders": "Üç Ders", mezuniyet: "Mezuniyet", genel: "" };
function sinavSatiri(q) {
  const liste = q.sinavlar?.length ? q.sinavlar : q.year ? [{ year: String(q.year), examType: q.examType ?? "genel" }] : [];
  const gruplar = new Map();
  for (const s of liste) {
    const ad = `${s.year} ${SINAV_ETIKET[s.examType] ?? ""}`.trim();
    if (!ad) continue;
    const k = gruplar.get(ad) ?? new Set();
    if (s.kitapcik) k.add(s.kitapcik);
    gruplar.set(ad, k);
  }
  return [...gruplar].map(([ad, k]) => (k.size ? `${ad} (${[...k].join(", ")})` : ad)).join(", ");
}
function soruKunyeOzeti(q) {
  const kaynak = q.source ?? (q.year || q.sinavlar?.length ? "cikmis-soru" : "soru-bankasi");
  const g = kaynak === "cikmis-soru" ? sinavSatiri(q).split(", ").filter(Boolean).sort((a, b) => b.localeCompare(a, "tr")) : [];
  if (!g.length) return kaynak === "cikmis-soru" ? "Çıkmış soru" : "Alıştırma";
  const ilk = g[0].replace(/ \(.*\)$/, "");
  return g.length > 1 ? `${ilk} +${g.length - 1}` : ilk;
}
function eskiPaketiNormallestir(p) {
  if (p.medyalar || !Array.isArray(p.videolar)) return p;
  const medyalar = p.videolar.map((v) => {
    const kod = String(v.kod);
    const aralik = {};
    for (const k of p.konular ?? []) if (k.video?.[kod]) aralik[k.no] = k.video[kod];
    return { id: kod, tur: "youtube", cesit: v.tur === "uzun-ozet" ? "uzun-anlatim" : v.tur, baslik: v.baslik, kaynak: v.yt, sure: v.sure ?? null, satirlar: v.satirlar, konuAraliklari: aralik };
  });
  return { ...p, medyalar };
}

const tr = (s) => s.toLocaleLowerCase("tr");
const KUTU_ADLARI = new Set(["not", "örnek", "dikkat", "tanım", "özet", "uyarı", "ipucu", "hatırlatma", "bilgi", "soru", "etkinlik", "ek bilgi", "senin projen", "yanıt ölçütü", "hangi sorun?", "hangi tercih?", "tasarım problemi", "tasarım süreci"]);
// kutu başlığı olarak koyu yazılan etiketler ("Ek bilgi: ...", "Senin projen") kavram sayılmaz (Zeki, 22 Kasım 2026, GİT411U ekran görüntüsü)
const ETIKET_ONEKI = /^(ek bilgi|senin projen|yanıt ölçütü)\b/i;

// ---- Türkçe kaba gövdeleme: ilk 5 harf (ek farklarını yok sayar) ----
function jetonlar(metin) {
  const sonuc = [];
  for (const m of tr(metin).matchAll(/[\p{L}\p{N}]+/gu)) {
    const w = m[0];
    if (w.length < 3 || /^\d+$/.test(w)) continue;
    sonuc.push(w.slice(0, 5));
  }
  return sonuc;
}

function vektor(parcalar) {
  // parcalar: [metin, ağırlık][]
  const v = new Map();
  for (const [metin, agirlik] of parcalar) {
    for (const j of jetonlar(metin)) v.set(j, (v.get(j) ?? 0) + agirlik);
  }
  return v;
}

function cumleBul(metin, terim) {
  const t = tr(terim);
  for (const par of metin.split("\n")) {
    const kucuk = tr(par);
    const i = kucuk.indexOf(t);
    if (i < 0) continue;
    // terimi içeren cümle
    const bas = Math.max(par.lastIndexOf(". ", i) + 2, 0);
    let son = par.indexOf(". ", i + t.length);
    son = son < 0 ? par.length : son + 1;
    const c = par.slice(bas, son).trim();
    if (c.length >= 25) return c.length > 320 ? c.slice(0, 317).replace(/\s+\S*$/, "") + "..." : c;
  }
  return null;
}


// ---- Soru çözüm videoları: döküm satırını çıkmış soruyla eşleştirir ----
const htmlMetin = (h) => decode(String(h ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function soruHazirla(yol) {
  if (!existsSync(yol)) return [];
  return JSON.parse(readFileSync(yol, "utf8"))
    .filter((q) => q.unitNumber >= 1 && q.unitNumber <= SON_UNITE)
    .map((q) => ({ q, metin: htmlMetin(q.text) + " " + Object.values(q.options ?? {}).map(htmlMetin).join(" ") }));
}
function soruyaBagla(satirlar, sorular) {
  if (!sorular.length || !satirlar.length) return;
  const df = new Map();
  const vek = sorular.map((s) => {
    const v = vektor([[s.metin, 1]]);
    for (const j of v.keys()) df.set(j, (df.get(j) ?? 0) + 1);
    return v;
  });
  const N = sorular.length;
  const norm = (v) => {
    const o = new Map();
    let t = 0;
    for (const [j, w] of v) {
      const x = Math.log(1 + w) * Math.log((N + 1) / ((df.get(j) ?? 0) + 0.5));
      if (x > 0) (o.set(j, x), (t += x * x));
    }
    t = Math.sqrt(t) || 1;
    for (const [j, x] of o) o.set(j, x / t);
    return o;
  };
  const sv = vek.map(norm);
  for (const s of satirlar) {
    const lv = norm(vektor([[s.m, 1]]));
    let en = 0;
    let enI = -1;
    sv.forEach((d, i) => {
      let c = 0;
      for (const [j, x] of lv) c += x * (d.get(j) ?? 0);
      if (c > en) ((en = c), (enI = i));
    });
    if (enI >= 0 && en >= 0.3) {
      const q = sorular[enI].q;
      s.q = String(q.id);
      s.u = q.unitNumber;
    }
  }
}

function oku(yol) {
  return JSON.parse(readFileSync(yol, "utf8"));
}

async function mevcutOdayiDokumleVeBol(ders, mevcutYol) {
  const veri = eskiPaketiNormallestir(oku(mevcutYol));
  const idAl = (url) => /(?:youtu\.be\/|v=)([\w-]{11})/.exec(url ?? "")?.[1] ?? null;
  let guncellendi = calismaMedyasiniAyikla(veri, UNI, ders);
  if (!veri.kitapYayini && existsSync(dokumKok) && Array.isArray(veri.medyalar) && Array.isArray(veri.konular) && veri.konular.length) {
    const dokumAdlari = readdirSync(dokumKok).filter((f) => f.startsWith(`${ders}-`) && f.endsWith(".json"));
    const dokumHarita = new Map();
    for (const f of dokumAdlari) {
      const d = oku(join(dokumKok, f));
      if (d.ders !== `${UNI}/${ders}` && !(UNI === "ataturk-aof" && d.ders === `ata-aof/${ders}`)) continue;
      const yt = idAl(d.video);
      if (yt && !dislananVideo(UNI, ders, yt) && Array.isArray(d.bolumler) && d.bolumler.length) dokumHarita.set(yt, d);
    }
    const soruVektorleri = soruHazirla(join(kok, "data", "questions", UNI, `${ders}.json`));
    for (const m of veri.medyalar) {
      if ((m.satirlar?.length ?? 0) > 0 || m.tur !== "youtube" || !dokumHarita.has(m.kaynak)) continue;
      const d = dokumHarita.get(m.kaynak);
      const satirlar = d.bolumler.map((b, i) => ({ i, bas: b.bas, bit: b.bit, k: b.konusmaci ?? "", m: b.metin, konu: null, g: 0 }));
      hizalaKonu(satirlar, adayKonular(m, veri.konular), {});
      if (m.cesit === "soru-cozum") soruyaBagla(satirlar, soruVektorleri);
      const konuAraliklari = {};
      for (const k of veri.konular) {
        const ilgili = satirlar.filter((s) => s.konu === k.no && !s.y);
        if (ilgili.length) konuAraliklari[k.no] = { ilk: ilgili[0].i, say: ilgili.length };
      }
      m.satirlar = satirlar;
      m.konuAraliklari = konuAraliklari;
      if (!m.sure && d.sure) m.sure = d.sure;
      guncellendi = true;
    }
  }
  if (guncellendi) {
    writeFileSync(mevcutYol, JSON.stringify(veri));
    console.log(`[calisma-odasi] ${UNI}/${ders}: mevcut oda dökümlerle zenginleştirildi`);
  }
  await unitePaketleriniYaz(veri);
}


// The Duyu source is a private AUZEF textbook. The public room publishes original notes,
// structured exercises and owned captions; the underlying MDX remains in the book repository.
function protectedRoom(uni, ders) {
  return uni === "auzef" && ["okul-oncesi-donemde-duyu-egitimi", "cocuklukta-yabanci-dil-olarak-turkce-ogretimi"].includes(ders);
}
export function guvenliOdaCiktisi(veri) {
  if (!protectedRoom(veri.uni, veri.ders)) return veri;
  const tokens = (s) => (s ?? "").normalize("NFKC").toLocaleLowerCase("tr").match(/[\p{L}\p{N}]+/gu) ?? [];
  const phrases = (s) => {
    const a = tokens(s);
    return Array.from({ length: Math.max(0, a.length - 24) }, (_, i) => a.slice(i, i + 25).join(" "));
  };
  const corpus = new Set(veri.konular.flatMap((k) => phrases(k.metin)));
  function editorial(value) {
    if (typeof value === "string") {
      return value.split(/\n\s*\n/).filter((p) => !phrases(p).some((s) => corpus.has(s))).join("\n\n").trim();
    }
    if (Array.isArray(value)) return value.map(editorial).filter(Boolean);
    if (value && typeof value === "object") return Object.fromEntries(
      Object.entries(value).filter(([k]) => k !== "dayanak")
        .map(([k, v]) => [k, editorial(v)])
        .filter(([, v]) => v !== "" && (!Array.isArray(v) || v.length)),
    );
    return value;
  }
  return {
    ...veri,
    kavramlar: veri.kavramlar.filter((k) => k.kaynak !== "kitap").map(editorial).filter((k) => k.tanim),
    konular: veri.konular.map(({ metin, html, anlatim, calisma, ...k }) => {
      const note = anlatim && editorial(anlatim);
      const exercise = calisma && editorial(calisma);
      return { ...k, ...(note ? { anlatim: note } : {}), ...(exercise ? { calisma: exercise } : {}) };
    }),
  };
}

// Fingerprint of the book files a room was packed from. The site freshness tour (suru packages/ders, bookDigest in
// site-baglama.ts) computes the same value and repacks the room when a unit or an activity file is added or changed.
export function kitapOzeti(kitap) {
  const ozet = createHash("sha1");
  for (const [dizin, desen] of [[kitap, /^unite-\d{2}\.mdx$/], [join(kitap, "etkinlik"), /^unite-\d{2}\.json$/]]) {
    if (!existsSync(dizin)) continue;
    for (const f of readdirSync(dizin).filter((x) => desen.test(x)).sort()) ozet.update(f).update(readFileSync(join(dizin, f)));
  }
  return ozet.digest("hex");
}

/** What a repacked room would take away from the published one: whole units, or the transcript of a video it still shows. */
export function roomLosses(published, next) {
  const units = new Set(next.uniteler.map((u) => u.no));
  const media = new Map(next.medyalar.map((m) => [m.kaynak, m.satirlar.length]));
  return [
    ...published.uniteler.filter((u) => !units.has(u.no)).map((u) => `ünite ${u.no}`),
    ...published.medyalar.filter((m) => m.satirlar?.length && media.get(m.kaynak) === 0).map((m) => `döküm ${m.kaynak}`),
  ];
}

async function paketle(ders) {
  const kitap = join(kitapKok, UNI, ders, "kitap");
  const mevcutYol = join(cikti, UNI === "ataturk-aof" ? `${ders}.json` : `${UNI}--${ders}.json`);
  if (!existsSync(kitap)) {
    // A protected room is never rebuilt without its book; the published room stays as it is.
    if (protectedRoom(UNI, ders)) return console.warn(`[calisma-odasi] ${UNI}/${ders}: korumalı odanın kitap girdisi yok, oda olduğu gibi kaldı`);
    if (existsSync(mevcutYol)) {
      await mevcutOdayiDokumleVeBol(ders, mevcutYol);
      return;
    }
    return console.warn(`[calisma-odasi] ${UNI}/${ders}: kitap yok, atlandı`);
  }
  const yayinYolu = join(kitap, "calisma-yayin.json");
  const kitapYayini = existsSync(yayinYolu) ? oku(yayinYolu) : null;
  if (kitapYayini && (kitapYayini.evre !== "metin" ||
      !Number.isInteger(kitapYayini.uniteSayisi) || kitapYayini.uniteSayisi < 1 ||
      kitapYayini.uniteSayisi > SON_UNITE || !/^[0-9a-f]{64}$/.test(kitapYayini.pdfSha256))) {
    throw new Error("Geçersiz kitap yayın belgesi: " + UNI + "/" + ders);
  }
  const sonUnite = kitapYayini?.uniteSayisi ?? SON_UNITE;
  const uniteler = [];
  for (let n = 1; n <= sonUnite; n++) {
    const f = join(kitap, `unite-${String(n).padStart(2, "0")}.mdx`);
    if (!existsSync(f)) continue;
    const u = parcala.uniteOku(readFileSync(f, "utf8"));
    if (u.konular.length) uniteler.push(u);
  }
  if (kitapYayini && uniteler.length !== sonUnite) {
    throw new Error("Güncel kitap ünitesi eksik: " + UNI + "/" + ders);
  }
  const { konular } = parcala.dersiParcala(uniteler, UNI, ders);
  const yeniKonuUnite = new Map(konular.map((k) => [k.no, k.unite]));
  // The reviewed book bodies are already Markdown. Keep their structure for the room;
  // plain text remains available for search and speech. Only opted-in book packages use this.
  const kitapAnlatimlari = new Map(
    kitapYayini ? uniteler.flatMap((u) => u.konular.map((k) => [
      k.no,
      k.govde.replace(/^#{1,6}[ \t]+\d+(?:\.\d+)*[ \t][^\n]*\n?/, "").trim(),
    ])) : [],
  );

  // Çalışma malzemesi
  const calisma = new Map();
  let etkinlikDosya = 0;
  for (const u of uniteler) {
    const f = join(kitap, "etkinlik", `unite-${String(u.unite).padStart(2, "0")}.json`);
    if (!existsSync(f)) continue;
    try {
      for (const [no, c] of calismaCoz(oku(f))) calisma.set(no, c);
      etkinlikDosya++;
    } catch {
      /* geçersiz dosya atlanır */
    }
  }

  // Sorular
  const soruDosyasi = join(kok, "data", "questions", UNI, `${ders}.json`);
  const sorular = {};
  if (existsSync(soruDosyasi)) {
    for (const q of oku(soruDosyasi)) {
      if (q.unitNumber >= 1 && q.unitNumber <= sonUnite &&
          (!kitapYayini || guncelKitapSorusu(q, yeniKonuUnite))) (sorular[q.unitNumber] ??= []).push(String(q.id));
    }
  }

  // Konular (yalnız gerekli alanlar)
  const konuListesi = konular.map((k) => {
    const c = calisma.get(k.no);
    return {
      no: k.no,
      baslik: k.baslik,
      unite: k.unite,
      sayfa: k.sayfa,
      html: k.html,
      metin: k.metin,
      ...(kitapAnlatimlari.get(k.no) ? { anlatim: kitapAnlatimlari.get(k.no) } : {}),
      kitapKavramlari: k.kavramlar,
      ...(c ? { calisma: c } : {}),
    };
  });

  // Kavram dizini: önce çalışma malzemesindeki terimler (tanımlı), sonra kitapta koyu geçen terimler
  const kavramlar = new Map();
  const ekle = (terim, tanim, no, kaynak) => {
    const a = tr(terim.trim());
    if (!tanim || kavramlar.has(a)) return;
    kavramlar.set(a, { terim: terim.trim(), tanim, konu: no, kaynak });
  };
  for (const k of konuListesi) for (const c of k.calisma?.kavramlar ?? []) ekle(c.terim, c.tanim, k.no, "etkinlik");
  if (!kitapYayini) for (const k of konuListesi) {
    for (const t of k.kitapKavramlari) {
      const kelime = t.split(/\s+/).length;
      if (t.length < 4 || t.length > 60 || kelime > 6 || KUTU_ADLARI.has(tr(t)) || ETIKET_ONEKI.test(t)) continue;
      const c = cumleBul(k.metin, t);
      if (c) ekle(t, c, k.no, "kitap");
    }
  }

  // Videolar: youtube-videolar.json kaydı + varsa döküm dosyaları (<ders>-<ad>.json; kisa-vize kısa özettir)
  const videolar = [];
  const kayitlar = kitapYayini ? [] : videoKaydi[`${UNI}/${ders}`] ?? [];
  const dokumAdlari = !kitapYayini && existsSync(dokumKok) ? readdirSync(dokumKok).filter((f) => f.startsWith(`${ders}-`) && f.endsWith(".json")) : [];
  const idAl = (url) => /(?:youtu\.be\/|v=)([\w-]{11})/.exec(url ?? "")?.[1] ?? null;
  const kullanilan = new Set();
  for (const k of kayitlar) {
    const yt = idAl(k.url);
    if (yt && !dislananVideo(UNI, ders, yt)) videolar.push({ yt, url: k.url, baslik: k.baslik, tur: turBul(k.baslik), sure: null, dokum: null });
  }
  for (const f of dokumAdlari) {
    const d = oku(join(dokumKok, f));
    if (d.ders !== `${UNI}/${ders}` && !(UNI === "ataturk-aof" && d.ders === `ata-aof/${ders}`)) continue;
    const yt = idAl(d.video);
    if (!yt || dislananVideo(UNI, ders, yt)) continue;
    let v = videolar.find((x) => x.yt === yt);
    if (!v) {
      const ad = f.slice(ders.length + 1, -5);
      const tur = ad === "kisa-vize" ? "kisa-ozet" : turBul("", ad);
      v = { yt, url: d.video, baslik: d.title ?? TUR_ADLARI[tur], tur, sure: null, dokum: null };
      if (yt) videolar.push(v);
      else continue;
    }
    v.dokum = d;
    v.sure = d.sure ?? null;
  }
  const soruVektorleri = soruHazirla(soruDosyasi);
  for (const v of videolar) {
    let kod = v.tur;
    for (let n = 2; kullanilan.has(kod); n++) kod = `${v.tur}-${n}`;
    kullanilan.add(kod);
    v.kod = kod;
    v.satirlar = (v.dokum?.bolumler ?? []).map((b, i) => ({ i, bas: b.bas, bit: b.bit, k: b.konusmaci, m: b.metin, konu: null, g: 0 }));
    hizalaKonu(v.satirlar, adayKonular(v, konuListesi), { onbellekYolu: join(kok, "data", "calisma-odasi", "etiket", `${ders}-${v.kod}.json`) });
    if (v.tur === "soru-cozum") soruyaBagla(v.satirlar, soruVektorleri);
  }
  // Sesler: medya ajanının sözleşmesi (data/calisma-odasi-medya/<ders>.json, dökümler <ders>/ klasöründe)
  const medyaKok = join(kok, "data", "calisma-odasi-medya");
  const sozlesme = join(medyaKok, `${UNI === "ataturk-aof" ? ders : `${UNI}--${ders}`}.json`);
  if (!kitapYayini && existsSync(sozlesme)) {
    const kayitlarM = oku(sozlesme).medyalar ?? [];
    // A YouTube entry with "parcalar" is one video made by joining those audio parts end to end (the long narration
    // video, Zeki 21 Nov 2026: "ses yerine video ekle"); it replaces them and takes their transcripts, shifted by the
    // running sum of the part lengths.
    const videoParcasi = new Set(kayitlarM.filter((x) => x.tur === "youtube").flatMap((x) => x.parcalar ?? []));
    const sesSatirlari = new Map();
    for (const x of kayitlarM) {
      if (x.tur !== "ses" || !x.kaynak) continue;
      const dokumYolu = join(medyaKok, ders, basename(x.dokum ?? ""));
      const d = x.dokum && existsSync(dokumYolu) ? oku(dokumYolu) : null;
      const satirlar = (d?.satirlar ?? []).map((b, i) => ({
        i, bas: b.bas, bit: b.bit, k: b.konusmaci ?? "", m: b.metin, konu: b.konu ?? null, g: b.guven ?? 0,
        ...(Number.isInteger(b.unite) && b.unite > 0 && kapsar(x, b.unite) ? { u: b.unite } : {}),
      }));
      // Açık eşlemede boş bırakılan konuyu tahminle doldurmayız.
      if (d?.konuEslemesi !== "acik" && satirlar.some((s) => !s.konu)) {
        hizalaKonu(satirlar, adayKonular(x, konuListesi), {});
      }
      sesSatirlari.set(x.id, { sure: x.sure ?? 0, satirlar });
      if (videoParcasi.has(x.id)) continue;
      videolar.push({ kod: x.id, ortam: "ses", tur: x.cesit ?? "uzun-anlatim", baslik: x.baslik, yt: x.kaynak, url: x.kaynak, sure: x.sure ?? null, unite: x.unite, kapak: x.kapak, satirlar });
    }
    for (const x of kayitlarM) {
      if (x.tur !== "youtube" || !x.kaynak || dislananVideo(UNI, ders, x.kaynak)) continue;
      const satirlar = [];
      let kayma = 0;
      let acikUnite = false;
      for (const id of x.parcalar ?? []) {
        const p = sesSatirlari.get(id);
        if (!p) continue;
        for (const s of p.satirlar) satirlar.push({ ...s, i: satirlar.length, bas: s.bas + kayma, bit: s.bit + kayma });
        kayma += p.sure;
      }
      // A single video of our own narration carries its own transcript file (scripts/medya-dokum-zamanlama.py)
      if (!satirlar.length && x.dokum) {
        const dokumYolu = join(medyaKok, ders, basename(x.dokum));
        const d = existsSync(dokumYolu) ? oku(dokumYolu) : null;
        const acik = acikSahipliVideoDokumu(d, x, `${UNI}/${ders}`, new Map(konuListesi.map((k) => [k.no, k.unite])), kapsar);
        if (acik) {
          if (!acik.gecerli) {
            const onceki = videolar.findIndex((v) => v.yt === x.kaynak);
            if (onceki >= 0) {
              kullanilan.delete(videolar[onceki].kod);
              videolar.splice(onceki, 1);
            }
            console.warn(`[calisma-odasi] ${UNI}/${ders}: sahiplik veya zaman doğrulanamadı, ${x.id} yan dökümü alınmadı`);
            continue;
          }
          acikUnite = true;
          satirlar.push(...acik.satirlar);
        } else {
          for (const b of d?.satirlar ?? []) {
            satirlar.push({ i: satirlar.length, bas: b.bas, bit: b.bit, k: b.konusmaci ?? "", m: b.metin, konu: b.konu ?? null, g: b.guven ?? 0 });
          }
          if (satirlar.some((s) => !s.konu)) hizalaKonu(satirlar, adayKonular(x, konuListesi), {});
        }
        kayma = satirlar.at(-1)?.bit ?? 0;
      }
      // the same video may also be listed in youtube-videolar.json (course page); keep one entry
      const onceki = videolar.findIndex((v) => v.yt === x.kaynak);
      if (onceki >= 0 && !satirlar.length) {
        if (x.baslik && (!videolar[onceki].baslik || Object.values(TUR_ADLARI).includes(videolar[onceki].baslik))) {
          videolar[onceki].baslik = x.baslik;
        }
        continue;
      }
      if (onceki >= 0) {
        kullanilan.delete(videolar[onceki].kod);
        videolar.splice(onceki, 1);
      }
      videolar.push({ kod: x.id, tur: x.cesit ?? "uzun-anlatim", baslik: x.baslik, yt: x.kaynak, url: `https://youtu.be/${x.kaynak}`, sure: x.sure ?? kayma, satirlar, ...(acikUnite ? { acikUnite } : {}) });
    }
  }
  // Written topic explanations: data/calisma-odasi/anlatim/<ders>.json ({no: markdown}) from scripts/konu-anlatimi-uret.py.
  const anlatimYolu = ekVeriYolu("anlatim", ders);
  if (existsSync(anlatimYolu)) {
    const anlatimlar = oku(anlatimYolu);
    for (const k of konuListesi) {
      // Match the exact display title used by the packaged topic; PDFs may print it in all caps.
      const result = writtenTopic(anlatimlar, { ...k, baslik: topicDisplayTitle(k.baslik) });
      if (result.status === "stale" || result.status === "legacy-review")
        console.warn(`[anlatim-kaynak] ${UNI}/${ders} ${k.no} ${k.baslik}: ${result.status}`);
      if (result.text && !RED_ANLATIM_RE.test(result.text)) k.anlatim = result.text;
    }
    console.log(`[calisma-odasi] ${ders}: ${konuListesi.filter((k) => k.anlatim).length} konuda yazılı konu anlatımı`);
  }
  // Topic drawings: data/calisma-odasi/gorsel/<ders>.json ({no: url}) written with the image files by auzeff-tui's
  // scripts/konu-gorseli-aktar.py into public/calisma/<ders>/gorsel/.
  const gorselYolu = ekVeriYolu("gorsel", ders);
  if (existsSync(gorselYolu)) {
    const gorseller = oku(gorselYolu);
    for (const k of konuListesi) if (typeof gorseller[k.no] === "string") k.gorsel = gorseller[k.no];
    console.log(`[calisma-odasi] ${ders}: ${konuListesi.filter((k) => k.gorsel).length} konuda görsel`);
  }

  // Book headings split over multiple lines become separate topics ("1.2 ... VE" + "1.3 ANLAMAK" or 3+ parts);
  // empty "Özet (devamı)" topics and textless leaf stubs (diagram/table/speaker labels from PDF extraction) carry nothing.
  // Merge into the neighbour topic and drop the empty leaf stubs while keeping parent heading nodes (topics with children).
  // Ids stay as they are (questions, transcripts and records are keyed by them); only printed number (goster) is renumbered.
  const bosluk = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const doluKonu = (k) => Boolean(bosluk(k.metin) || bosluk(k.html) || bosluk(k.anlatim) || k.gorsel);
  const ustDal = (no) => (no.includes(".") ? no.slice(0, no.lastIndexOf(".")) : "");
  const takma = new Map();
  for (let i = 0; i < konuListesi.length; i++) {
    const a = konuListesi[i];
    const govde = bosluk(a.metin);
    if (!a.calisma && !a.gorsel && govde) {
      let eslesenSon = -1;
      for (let j = i + 1; j < Math.min(konuListesi.length, i + 6); j++) {
        if (konuListesi[j].unite !== a.unite) break;
        const parcalar = konuListesi.slice(i, j + 1);
        const araBos = parcalar.slice(1, -1).every((x) => !doluKonu(x) && !x.calisma);
        if (!araBos) break;
        if (govde === bosluk(parcalar.map((x) => x.baslik).join(" "))) {
          eslesenSon = j;
          break;
        }
      }
      if (eslesenSon > i) {
        const hedef = konuListesi[eslesenSon];
        hedef.baslik = govde;
        for (let k = i; k < eslesenSon; k++) takma.set(konuListesi[k].no, hedef.no);
        i = eslesenSon;
        continue;
      }
    }
    if (!doluKonu(a) && !a.calisma && /^özet\s*\(?\s*devamı\s*\)?$/i.test(bosluk(a.baslik))) {
      takma.set(a.no, konuListesi[i - 1]?.no ?? a.no);
    }
  }
  let degisti = true;
  while (degisti) {
    degisti = false;
    const aktif = konuListesi.filter((k) => !takma.has(k.no));
    for (let idx = 0; idx < aktif.length; idx++) {
      const a = aktif[idx];
      if (doluKonu(a)) continue;
      if (aktif.some((x) => x.no.startsWith(a.no + "."))) continue; // parent heading node: keep
      const aDal = ustDal(a.no);
      const ayniUnite = (x) => x.unite === a.unite && x.no !== a.no && doluKonu(x);
      const sonrakiKardes = aktif.slice(idx + 1).find((x) => ayniUnite(x) && ustDal(x.no) === aDal);
      const ebeveyn = aDal ? aktif.find((x) => ayniUnite(x) && x.no === aDal) : null;
      const oncekiKardes = [...aktif.slice(0, idx)].reverse().find((x) => ayniUnite(x) && ustDal(x.no) === aDal);
      const sonrakiDolu = aktif.slice(idx + 1).find(ayniUnite);
      const oncekiDolu = [...aktif.slice(0, idx)].reverse().find(ayniUnite);
      const hedef = sonrakiKardes ?? ebeveyn ?? oncekiKardes ?? sonrakiDolu ?? oncekiDolu;
      if (!hedef) continue;
      if (
        hedef === sonrakiKardes &&
        aktif[idx + 1] === sonrakiKardes &&
        /^çeviri\b/i.test(bosluk(a.baslik)) &&
        !tr(sonrakiKardes.baslik).includes("çeviri")
      ) {
        sonrakiKardes.baslik = `${bosluk(a.baslik)}: ${sonrakiKardes.baslik}`;
      }
      if (!hedef.calisma && a.calisma) hedef.calisma = a.calisma;
      takma.set(a.no, hedef.no);
      degisti = true;
    }
  }
  for (const [k, v] of takma) {
    let cur = v;
    const goruldu = new Set([k]);
    while (takma.has(cur) && !goruldu.has(cur)) {
      goruldu.add(cur);
      cur = takma.get(cur);
    }
    takma.set(k, cur);
  }
  for (let i = konuListesi.length - 1; i >= 0; i--) if (takma.has(konuListesi[i].no)) konuListesi.splice(i, 1);
  for (const v of kavramlar.values()) if (takma.has(v.konu)) v.konu = takma.get(v.konu);
  for (const v of videolar) for (const s of v.satirlar) if (s.konu && takma.has(s.konu)) s.konu = takma.get(s.konu);
  const sayac = new Map();
  for (const k of konuListesi) {
    k.baslik = topicDisplayTitle(k.baslik);
    const derinlik = k.no.split(".").length;
    const say = sayac.get(k.unite) ?? [];
    say.length = Math.max(say.length, derinlik);
    say[derinlik - 1] = (say[derinlik - 1] ?? 0) + 1;
    for (let d = derinlik; d < say.length; d++) say[d] = 0;
    sayac.set(k.unite, say);
    k.goster = [k.unite, ...Array.from(say.slice(1, derinlik), (n) => n || 1)].join("."); // Array.from fills holes left by skipped levels
  }
  if (takma.size) console.log(`[calisma-odasi] ${ders}: ${takma.size} bölünmüş başlık ya da boş konu birleştirildi (${[...takma.keys()].join(", ")})`);
  // Proper names (people, civilizations, places, events, works...): data/calisma-odasi/adlar/<ders>.json from scripts/adlar-uret.py.
  // They become underlined terms like concepts, with tur set so the page can list them apart.
  const adlarYolu = ekVeriYolu("adlar", ders);
  if (existsSync(adlarYolu)) {
    const konuVar = new Set(konuListesi.map((k) => k.no));
    let adSayisi = 0;
    const adKaydi = oku(adlarYolu);
    // book text first, then names the written explanations add (first source that names a person wins)
    for (const liste of [...Object.values(adKaydi.uniteler ?? {}), ...Object.values(adKaydi.anlatimUniteler ?? {}), ...Object.values(adKaydi.ekUniteler ?? {})]) {
      for (const x of liste) {
        const terim = (x.terim ?? "").trim();
        const anahtar = tr(terim);
        if (terim.length < 3 || !x.tanim) continue;
        const konular = (x.konular ?? []).map((n) => takma.get(n) ?? n).filter((n) => konuVar.has(n));
        if (!konular.length) continue;
        const onceki = kavramlar.get(anahtar);
        if (onceki?.tur) continue; // first unit that names it wins
        const baslik = [x.ad && x.ad !== terim ? x.ad : null, x.yasam ? `(${x.yasam})` : null].filter(Boolean).join(" ");
        // other ways the text writes the same name: full name, initial + surname ("M. Weber")
        const digerYazim = new Set();
        const tam = (x.ad ?? "").trim();
        if (tam && tr(tam) !== anahtar) digerYazim.add(tam);
        const kelimeler = tam.split(/\s+/).filter(Boolean);
        if ((x.tur ?? "kisi") === "kisi" && kelimeler.length >= 2) digerYazim.add(`${kelimeler[0][0]}. ${kelimeler.slice(1).join(" ")}`);
        for (const t of digerYazim) if (kavramlar.has(tr(t)) && !kavramlar.get(tr(t)).tur) kavramlar.delete(tr(t));
        kavramlar.set(anahtar, { terim, tanim: baslik ? `${baslik}. ${x.tanim}` : x.tanim, konu: konular[0], kaynak: "ad", tur: x.tur ?? "kisi", ...(digerYazim.size ? { takma: [...digerYazim] } : {}) });
        adSayisi++;
      }
    }
    console.log(`[calisma-odasi] ${ders}: ${adSayisi} özel ad (kişi, topluluk, yer, olay...)`);
  }
  const medyalar = videolar.map((v) => {
    const konuAraliklari = {};
    for (const k of konuListesi) {
      const ilgili = v.satirlar.filter((s) => s.konu === k.no && !s.y);
      if (ilgili.length) konuAraliklari[k.no] = { ilk: ilgili[0].i, say: ilgili.length };
    }
    return {
      id: v.kod,
      tur: v.ortam ?? "youtube",
      cesit: v.tur,
      baslik: v.baslik,
      kaynak: v.yt,
      sure: v.sure,
      ...(v.unite ? { unite: v.unite } : {}),
      ...(v.kapak ? { kapak: v.kapak } : {}),
      ...(v.acikUnite ? { acikUnite: true } : {}),
      satirlar: v.satirlar,
      konuAraliklari,
    };
  });
  const dersBilgisiYolu = join(kitapKok, UNI, ders, "canli", "ders-bilgisi.md");
  const dersBilgisi = existsSync(dersBilgisiYolu) ? readFileSync(dersBilgisiYolu, "utf8").trim() : "";
  const veri = {
    ders,
    uni: UNI,
    uretim: new Date().toISOString().slice(0, 10),
    kitapOzeti: kitapOzeti(kitap),
    ...(dersBilgisi ? { dersBilgisi } : {}),
    ...(kitapYayini ? { kitapYayini } : {}),
    medyalar,
    uniteler: uniteler.map((u) => ({ no: u.unite, baslik: buyukHarfiDuzelt(u.baslik), konular: konuListesi.filter((k) => k.unite === u.unite).map((k) => k.no) })),
    konular: konuListesi.map(({ kitapKavramlari, ...k }) => {
      void kitapKavramlari;
      return k;
    }),
    kavramlar: [...kavramlar.values()],
    sorular,
  };
  if (!veri.konular.length) {
    console.log(`[calisma-odasi] ${ders}: konu anlatımı yok, paket yazılmadı`);
    return;
  }
  mkdirSync(cikti, { recursive: true });
  // aynı ders kimliği başka üniversitelerde de var: ATA dışındaki paketler üniversite önekli adlanır
  const yol = join(cikti, UNI === "ataturk-aof" ? `${ders}.json` : `${UNI}--${ders}.json`);
  const publicRoom = guvenliOdaCiktisi(veri);
  // An unchanged room keeps its date, so packing again on another day changes no file.
  const oncekiOda = existsSync(yol) ? oku(yol) : null;
  const losses = oncekiOda?.medyalar && oncekiOda.uniteler ? roomLosses(oncekiOda, publicRoom) : [];
  if (losses.length) {
    return console.warn(`[calisma-odasi] ${UNI}/${ders}: yayındaki oda korundu, yeni paket şunları düşürüyordu: ${losses.join(", ")}`);
  }
  if (oncekiOda && JSON.stringify({ ...publicRoom, uretim: oncekiOda.uretim }) === JSON.stringify(oncekiOda)) publicRoom.uretim = oncekiOda.uretim;
  writeFileSync(yol, JSON.stringify(publicRoom));
  const kb = Math.round(statSync(yol).size / 1024);
  const satirSayisi = videolar.reduce((t, v) => t + v.satirlar.length, 0);
  const calismali = veri.konular.filter((k) => k.calisma).length;
  console.log(
    `[calisma-odasi] ${ders}: ${veri.konular.length} konu (${calismali} çalışma malzemeli, ${etkinlikDosya} etkinlik dosyası), ${videolar.length} medya, ${satirSayisi} satır, ${veri.kavramlar.length} kavram, ${kb} KB`,
  );
  await unitePaketleriniYaz(publicRoom, takma);
}

function guncelKitapSorusu(q, konuUnite) {
  return ["ayni-konu", "konu-tasindi", "guncel-konu"].includes(q.mufredatDurumu) &&
    konuUnite.get(String(q.section ?? "")) === q.unitNumber;
}

// ODYD0001 refreshed units must not inherit an unreviewed legacy answer-page
// number as a parent-topic link. Keep the question in the unit quiz itself.
const ODYD0001_REFRESHED_UNITS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14]);
export function paketSoruKonusu(q, uni, ders, konuUnite, takma) {
  const no = String(q.section ?? "");
  if (!no) return undefined;
  if (uni === "auzef" && ders === "yabanci-dil-i" && ODYD0001_REFRESHED_UNITS.has(q.unitNumber)) {
    return guncelKitapSorusu(q, konuUnite) ? no : undefined;
  }
  return takma.get(no) ?? no;
}

async function unitePaketleriniYaz(hamVeri, takma = new Map()) {
  const veri = eskiPaketiNormallestir(hamVeri);
  calismaMedyasiniAyikla(veri, veri.uni, veri.ders);
  const dersDizini = join(publicCikti, veri.uni, veri.ders);
  mkdirSync(dersDizini, { recursive: true });
  const soruYolu = join(kok, "data", "questions", veri.uni, `${veri.ders}.json`);
  const tumSorular = existsSync(soruYolu) ? oku(soruYolu) : [];
  const konuUnite = new Map(veri.konular.map((k) => [k.no, k.unite]));
  const ilkUniteNo = veri.uniteler[0]?.no ?? 1;

  // Assign each line of each media to a unit
  const medyaUniteSatirlari = new Map();
  for (const m of veri.medyalar) {
    const uHarita = new Map();
    if (m.unite) {
      uHarita.set(m.unite, m.satirlar.map((s, idx) => ({ ...s, i: idx })));
    } else {
      let sonUnite = ilkUniteNo;
      for (const s of m.satirlar) {
        if (m.acikUnite && !s.u) continue;
        const uNo =
          (s.u && Number.isFinite(s.u) ? s.u : null) ??
          (s.konu ? (konuUnite.get(s.konu) ?? Number.parseInt(s.konu.split(".")[0], 10)) : null) ??
          sonUnite;
        sonUnite = uNo;
        const l = uHarita.get(uNo) ?? [];
        l.push({ ...s, i: l.length });
        uHarita.set(uNo, l);
      }
    }
    medyaUniteSatirlari.set(m.id, uHarita);
  }

  const manifestUniteler = [];
  for (const u of veri.uniteler) {
    const kod = String(u.no).padStart(2, "0");
    const dosyaAdi = `unite-${kod}.json`;
    const adres = `/calisma/${veri.uni}/${veri.ders}/${dosyaAdi}`;
    const uniteKonulari = veri.konular.filter((k) => k.unite === u.no);
    const konuSeti = new Set(uniteKonulari.map((k) => k.no));
    const uniteKavramlari = veri.kavramlar
      .filter((kv) => konuSeti.has(kv.konu))
      .map((kv) => ({
        ...kv,
        tanim: kv.kaynak === "kitap" && kv.tanim.length > 180 ? `${kv.tanim.slice(0, 177).replace(/\s+\S*$/, "")}...` : kv.tanim,
      }));

    const uniteMedyalari = [];
    for (const m of veri.medyalar) {
      if (!kapsar(m, u.no)) continue;
      const satirlar = medyaUniteSatirlari.get(m.id)?.get(u.no) ?? [];
      const konuAraliklari = {};
      for (const k of uniteKonulari) {
        const ilgili = satirlar.filter((s) => s.konu === k.no && !s.y);
        if (ilgili.length) konuAraliklari[k.no] = { ilk: ilgili[0].i, say: ilgili.length };
      }
      if (!satirlar.length && !Object.keys(konuAraliklari).length && m.unite !== u.no) continue;
      uniteMedyalari.push({
        id: m.id,
        tur: m.tur,
        cesit: m.cesit,
        baslik: m.baslik,
        kaynak: m.kaynak,
        sure: m.sure,
        ...(m.unite ? { unite: m.unite } : {}),
        ...(m.kapak ? { kapak: m.kapak } : {}),
        ...(m.dalga ? { dalga: m.dalga } : {}),
        satirlar,
        konuAraliklari,
      });
    }

    const uniteSorulari = tumSorular
      .filter((q) => q.unitNumber === u.no && (q.correctAnswer || q.answer) &&
        (!veri.kitapYayini || guncelKitapSorusu(q, konuUnite)))
      .map((q, i) => {
        const opts = Array.isArray(q.options)
          ? Object.fromEntries(q.options.map((o) => [o.key, toPlainText(o.text)]))
          : Object.fromEntries(Object.entries(q.options ?? {}).map(([k, v]) => [k, toPlainText(String(v))]));
        const sl = sinavSatiri(q);
        const konu = paketSoruKonusu(q, veri.uni, veri.ders, konuUnite, takma);
        const hamAciklama = toPlainText(q.explanation ?? "");
        const aciklama = hamAciklama.length > 240 ? `${hamAciklama.slice(0, 237).replace(/\s+\S*$/, "")}...` : hamAciklama;
        return {
          id: String(q.id),
          no: i + 1,
          text: soruTanitiminiTemizle(toPlainText(q.text)),
          options: opts,
          answer: String(q.correctAnswer ?? q.answer),
          explanation: aciklama,
          sinav: soruKunyeOzeti(q),
          ...(sl ? { sinavlar: sl } : {}),
          ...(konu ? { konu } : {}),
        };
      });

    const hafifKonular = uniteKonulari.map((k) => {
      const anlatimVar = Boolean(k.anlatim);
      const kipTamMetin = Boolean(veri.kitapYayini);
      const kisalt = anlatimVar && !kipTamMetin;
      const calisma = k.calisma
        ? (() => {
            const { kavramlar: _kav, temelNoktalar, miniTest, sebepSonuclar, ornekler, benzetmeler, tartismaSorulari, ...kalanCalisma } = k.calisma;
            void _kav;
            return {
              ...kalanCalisma,
              ...(temelNoktalar?.length ? { temelNoktalar: kisalt ? temelNoktalar.slice(0, 4) : temelNoktalar } : {}),
              ...(sebepSonuclar?.length ? { sebepSonuclar: kisalt ? sebepSonuclar.slice(0, 2) : sebepSonuclar } : {}),
              ...(ornekler?.length ? { ornekler: kisalt ? ornekler.slice(0, 2) : ornekler } : {}),
              ...(benzetmeler?.length ? { benzetmeler: kisalt ? benzetmeler.slice(0, 2) : benzetmeler } : {}),
              ...(tartismaSorulari?.length ? { tartismaSorulari: kisalt ? tartismaSorulari.slice(0, 2) : tartismaSorulari } : {}),
              ...(miniTest?.length
                ? {
                    miniTest: (kisalt ? miniTest.slice(0, 2) : miniTest).map((m) => ({
                      ...m,
                      ...(m.dayanak
                        ? {
                            dayanak:
                              m.dayanak.replace(/\s*\[\d+\]/g, "").length > 140
                                ? `${m.dayanak.replace(/\s*\[\d+\]/g, "").slice(0, 137).replace(/\s+\S*$/, "")}...`
                                : m.dayanak.replace(/\s*\[\d+\]/g, ""),
                          }
                        : {}),
                    })),
                  }
                : {}),
            };
          })()
        : undefined;
      return {
        no: k.no,
        ...(k.goster ? { goster: k.goster } : {}),
        baslik: k.baslik,
        unite: k.unite,
        sayfa: k.sayfa,
        ...(k.anlatim ? { anlatim: k.anlatim } : {}),
        ...(calisma ? { calisma } : {}),
        ...(k.gorsel ? { gorsel: k.gorsel } : {}),
        ...(!anlatimVar || kipTamMetin ? { metin: k.metin } : {}),
      };
    });

    const ilkMedya = uniteMedyalari[0] ?? null;
    const dokum = ilkMedya?.satirlar ?? [];
    const unitePaketi = {
      ders: veri.ders,
      uni: veri.uni,
      unite: u.no,
      baslik: u.baslik,
      medyalar: uniteMedyalari,
      konular: hafifKonular,
      kavramlar: uniteKavramlari,
      sorular: uniteSorulari,
    };

    const uniteJson = JSON.stringify(unitePaketi);
    const uniteYolu = join(dersDizini, dosyaAdi);
    writeFileSync(uniteYolu, uniteJson);
    const boyut = Buffer.byteLength(uniteJson);

    let sure = ilkMedya?.unite === u.no ? ilkMedya.sure : null;
    if (sure === null && dokum.length) {
      sure = Math.max(0, Math.round((dokum[dokum.length - 1].bit ?? dokum[dokum.length - 1].bas) - (dokum[0].bas ?? 0)));
    }

    manifestUniteler.push({
      no: u.no,
      kod,
      baslik: u.baslik,
      adres,
      boyut,
      sha256: createHash("sha256").update(uniteJson).digest("hex"),
      sure,
      videoId: ilkMedya?.kaynak ?? veri.medyalar.find((m) => kapsar(m, u.no) && (!m.acikUnite || medyaUniteSatirlari.get(m.id)?.has(u.no)))?.kaynak ?? null,
      konular: u.konular,
      konuBasliklari: uniteKonulari
        .filter((k) => k.no.split(".").length <= 2)
        .map((k) => ({
          no: k.no,
          ...(k.goster ? { goster: k.goster } : {}),
          baslik: k.baslik,
          sayfa: k.sayfa,
        })),
      soruSayisi: uniteSorulari.length,
    });
  }

  const manifest = {
    ders: veri.ders,
    uni: veri.uni,
    uretim: veri.uretim,
    ...(veri.dersBilgisi ? { dersBilgisi: veri.dersBilgisi } : {}),
    konuSayisi: veri.konular.length,
    medyalar: veri.medyalar.map(({ satirlar: _s, ...m }) => {
      void _s;
      return m;
    }),
    uniteler: manifestUniteler,
  };
  writeFileSync(join(dersDizini, "manifest.json"), JSON.stringify(manifest));
}

function hedefUniversiteleriCoz(seciliArgumanlar) {
  const ham = (process.env.CALISMA_UNI ?? "").trim();
  if (!ham) return seciliArgumanlar.length ? ["ataturk-aof"] : TUM_UNIVERSITELER;
  if (ham === "all" || ham === "tumu") return TUM_UNIVERSITELER;
  return ham.split(",").map((s) => s.trim()).filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const secili = process.argv.slice(2);
  const universiteler = hedefUniversiteleriCoz(secili);
  for (const uni of universiteler) {
    uniAyarla(uni);
    if (existsSync(kitapKok) || existsSync(cikti)) {
      for (const d of secili.length ? secili : DERSLER) await paketle(d);
    }
  }
}
