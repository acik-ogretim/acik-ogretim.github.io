import { bookReferenceSchema } from "../question-source-reference.ts";
// Bundle written by scripts/calisma-odasi-paketle.mjs (src/data/calisma-odasi/<ders>.json), validated once on load.
import { z } from "zod";
import { CalismaSemasi } from "../konu/calisma.ts";

const KonuTemel = z.object({
  no: z.string(),
  goster: z.string().optional(), // printed number; no stays the key
  baslik: z.string(),
  unite: z.number(),
  sayfa: z.number(),
  html: z.string().default(""), // rooms of private textbooks carry notes and exercises only
  metin: z.string().default(""),
  calisma: CalismaSemasi.optional(),
  anlatim: z.string().optional(), // written topic explanation (Markdown) from scripts/konu-anlatimi-uret.py
  gorsel: z.string().optional(), // same-origin topic drawing URL (legacy /calisma/.../gorsel/ or content-addressed /medya/gorsel/), shown above the explanation
});
/** Per media id: first line and number of lines where that media covers the topic (derived from medya.konuAraliklari on load). */
export const KonuSemasi = KonuTemel.extend({ video: z.record(z.string(), z.object({ ilk: z.number(), say: z.number() })) });
export type CalismaKonu = z.infer<typeof KonuSemasi>;

export const SatirSemasi = z.object({
  i: z.number(),
  bas: z.number(),
  bit: z.number(),
  k: z.string(),
  m: z.string(),
  konu: z.string().nullable(),
  g: z.number(),
  y: z.number().optional(), // 1: assigned to the nearest topic (below the match threshold)
  q: z.string().optional(), // question id (question-solving videos)
  u: z.number().optional(), // unit of that question
});
export type CalismaSatiri = z.infer<typeof SatirSemasi>;

// Media kinds follow src/lib/ders-paketi/sema.ts (tur: youtube | ses, cesit: kisa-ozet | uzun-anlatim | soru-cozum | diger).
export const MedyaCesitleri = ["kisa-ozet", "uzun-anlatim", "soru-cozum", "diger"] as const;
export type MedyaCesidi = (typeof MedyaCesitleri)[number];
export const CESIT_ADI: Record<MedyaCesidi, string> = { "kisa-ozet": "Kısa özet", "uzun-anlatim": "Uzun anlatım", "soru-cozum": "Soru çözümü", diger: "Medya" };
export const CESIT_EKLI: Record<MedyaCesidi, string> = { "kisa-ozet": "Kısa özette", "uzun-anlatim": "Uzun anlatımda", "soru-cozum": "Soru çözümünde", diger: "Medyada" };
const AralikSemasi = z.record(z.string(), z.object({ ilk: z.number(), say: z.number() }));
export const MedyaSemasi = z.object({
  id: z.string(),
  tur: z.enum(["youtube", "ses"]),
  cesit: z.enum(MedyaCesitleri),
  baslik: z.string(),
  /** YouTube video id, or the absolute https URL of the audio file. */
  kaynak: z.string(),
  sure: z.number().nullable(),
  unite: z.number().optional(),
  acikUnite: z.boolean().optional(),
  kapak: z.string().optional(),
  /** Peaks 0..1 for the audio waveform (optional). */
  dalga: z.array(z.number()).optional(),
  satirlar: z.array(SatirSemasi),
  konuAraliklari: AralikSemasi,
});
export type CalismaMedyasi = z.infer<typeof MedyaSemasi>;
export type CalismaVideosu = CalismaMedyasi;

export function medyaUniteyiKapsar(m: { unite?: number; baslik?: string }, no: number): boolean {
  if (m.unite) return m.unite === no;
  const aralik = /(?:^|\D)(\d+)\s*[-–—]\s*(\d+)\.\s*Ünite/iu.exec(m.baslik ?? "");
  return !aralik || (no >= Number(aralik[1]) && no <= Number(aralik[2]));
}

/** Label of a media item in the selector: "Uzun anlatım · Ünite 3". */
export const medyaAdi = (m: Pick<CalismaMedyasi, "cesit" | "unite">): string => `${CESIT_ADI[m.cesit]}${m.unite ? ` · Ünite ${m.unite}` : ""}`;
/** Label of a topic chip: "Videoda 12:34", "Uzun anlatımda Ünite 2 · 08:10". */
export const medyaCipEtiketi = (m: Pick<CalismaMedyasi, "cesit" | "unite" | "tur">, zaman: string): string => {
  const yer = m.tur === "youtube" && m.cesit === "kisa-ozet" ? "Videoda" : CESIT_EKLI[m.cesit];
  return `${yer} ${zaman}`;
};

export const AdTurleri = ["kisi", "topluluk", "yer", "olay", "eser", "kurum", "akim"] as const;
export const KavramSemasi = z.object({
  terim: z.string(),
  tanim: z.string(),
  konu: z.string(),
  kaynak: z.enum(["etkinlik", "kitap", "ad"]),
  tur: z.enum(AdTurleri).optional(), // set for proper names; plain concepts have none
  takma: z.array(z.string()).optional(), // other spellings of the same name (full name, "M. Weber"), matched like the term
});
export type CalismaKavrami = z.infer<typeof KavramSemasi>;

const PaketTemel = z.object({
  ders: z.string(),
  uni: z.string(),
  uretim: z.string(),
  dersBilgisi: z.string().optional(),
  medyalar: z.array(MedyaSemasi),
  uniteler: z.array(z.object({ no: z.number(), baslik: z.string(), konular: z.array(z.string()) })),
  konular: z.array(KonuTemel),
  kavramlar: z.array(KavramSemasi),
  sorular: z.record(z.string(), z.array(z.string())),
});

/** Bundles written before the media schema carry `videolar` (+ per-topic `video`): convert them on load. */
function eskiyiCevir(ham: unknown): unknown {
  const p = ham as { videolar?: Record<string, unknown>[]; medyalar?: unknown; konular?: { no: string; video?: Record<string, { ilk: number; say: number }> }[] };
  if (!p || typeof p !== "object" || p.medyalar || !Array.isArray(p.videolar)) return ham;
  const medyalar = p.videolar.map((v) => {
    const kod = String(v.kod);
    const aralik: Record<string, { ilk: number; say: number }> = {};
    for (const k of p.konular ?? []) if (k.video?.[kod]) aralik[k.no] = k.video[kod];
    return { id: kod, tur: "youtube", cesit: v.tur === "uzun-ozet" ? "uzun-anlatim" : v.tur, baslik: v.baslik, kaynak: v.yt, sure: v.sure ?? null, satirlar: v.satirlar, konuAraliklari: aralik };
  });
  const { videolar: _eski, ...kalan } = p as Record<string, unknown>;
  void _eski;
  return { ...kalan, medyalar };
}

export const PaketSemasi = z.preprocess(eskiyiCevir, PaketTemel).transform((p) => ({
  ...p,
  konular: p.konular.map((k) => ({
    ...k,
    video: Object.fromEntries(p.medyalar.flatMap((m) => (m.konuAraliklari[k.no] ? [[m.id, m.konuAraliklari[k.no]] as const] : []))),
  })),
}));
export type CalismaPaketi = z.output<typeof PaketSemasi>;

export const ManifestMedyaSemasi = MedyaSemasi.omit({ satirlar: true });
export type CalismaManifestMedyasi = z.infer<typeof ManifestMedyaSemasi>;

export const ManifestUniteSemasi = z.object({
  no: z.number(),
  kod: z.string(),
  baslik: z.string(),
  adres: z.string(),
  boyut: z.number(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  sure: z.number().nullable(),
  videoId: z.string().nullable(),
  konular: z.array(z.string()),
  konuBasliklari: z
    .array(
      z.object({
        no: z.string(),
        goster: z.string().optional(),
        baslik: z.string(),
        sayfa: z.number(),
      }),
    )
    .default([]),
  soruSayisi: z.number().default(0),
});
export type CalismaManifestUnite = z.infer<typeof ManifestUniteSemasi>;

export const ManifestSemasi = z.object({
  ders: z.string(),
  uni: z.string(),
  uretim: z.string(),
  dersBilgisi: z.string().optional(),
  konuSayisi: z.number().default(0),
  medyalar: z.array(ManifestMedyaSemasi),
  uniteler: z.array(ManifestUniteSemasi),
});
export type CalismaManifesti = z.infer<typeof ManifestSemasi>;

export const UniteSorusuSemasi = z.object({
  id: z.string(),
  no: z.number(),
  text: z.string(),
  options: z.record(z.string(), z.string()),
  answer: z.string(),
  explanation: z.string(),
  bookQuote: z.string().optional(),
  bookReference: bookReferenceSchema.optional(),
  sinav: z.string().optional(),
  sinavlar: z.string().optional(),
  konu: z.string().optional(),
});
export type CalismaUniteSorusu = z.infer<typeof UniteSorusuSemasi>;


const KAVRAM_ATLA = new Set([
  "not",
  "örnek",
  "örneğin",
  "kitap önerisi",
  "dikkat",
  "tanım",
  "özet",
  "uyarı",
  "ipucu",
  "hatırlatma",
  "bilgi",
  "soru",
  "etkinlik",
  "ek bilgi",
  "senin projen",
  "yanıt ölçütü",
  "kazanımlar",
  "özlü söz",
  "giriş",
  "sonuç",
]);

// Extract an actual, complete source sentence rather than a fixed-width character slice.
// The bound rejects oversized or incomplete sentences; it never manufactures punctuation or an ellipsis.
function tamCumle(metin: string, terim?: string): string | null {
  const bolucu = new Intl.Segmenter("tr", { granularity: "sentence" });
  const anahtar = terim?.toLocaleLowerCase("tr");
  for (const { segment } of bolucu.segment(metin)) {
    const cumle = segment.trim();
    if (anahtar && !cumle.toLocaleLowerCase("tr").includes(anahtar)) continue;
    if (cumle.length < 25 || cumle.length > 500 || !/[.!?]["'”’»)]*$/u.test(cumle) || /(?:\.{2,}|…)["'”’»)]*$/u.test(cumle)) continue;
    return cumle;
  }
  return null;
}

function cumleCikar(kaynakMetin: string, terim: string): string | null {
  const temiz = kaynakMetin.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/^#{1,6}\s+.*$/gm, "");
  for (const satir of temiz.split(/\n+/)) {
    const par = satir.replace(/^[-*•\d.)+\s]+/, "").trim();
    const cumle = tamCumle(par, terim);
    if (cumle) return cumle;
  }
  return null;
}

/**
 * Populates unit concepts from bold Markdown terms (`**terim**`) or textbook sentences when a unit bundle
 * was packaged with an empty `kavramlar` array (e.g. courses that only have `anlatim` or `metin`).
 */
export function eksikKavramlariTamamla(
  konular: { no: string; anlatim?: string; metin?: string }[],
  mevcut: CalismaKavrami[],
): CalismaKavrami[] {
  if (mevcut.length > 0) return mevcut;
  const bulunan = new Map<string, CalismaKavrami>();
  for (const k of konular) {
    const kaynak = `${k.anlatim ?? ""}\n${k.metin ?? ""}`;
    for (const m of kaynak.matchAll(/\*\*([^*\n]{4,55})\*\*/g)) {
      const terim = m[1].replace(/[:.,;!?]+$/, "").trim();
      const anahtar = terim.toLocaleLowerCase("tr");
      const kelimeSayisi = terim.split(/\s+/).length;
      if (
        terim.length < 4 ||
        terim.length > 55 ||
        kelimeSayisi > 5 ||
        KAVRAM_ATLA.has(anahtar) ||
        bulunan.has(anahtar)
      ) {
        continue;
      }
      const tanim = cumleCikar(kaynak, terim);
      if (tanim) {
        bulunan.set(anahtar, {
          terim,
          tanim,
          konu: k.no,
          kaynak: "kitap",
        });
      }
    }
    if (bulunan.size === 0 && k.metin) {
      for (const m of k.metin.matchAll(/^([A-ZÇĞİÖŞÜ][\p{L} \t-]{3,42})[ \t]*[:;][ \t]*([^\r\n]*)$/gmu)) {
        const terim = m[1].trim();
        const anahtar = terim.toLocaleLowerCase("tr");
        const kelimeSayisi = terim.split(/\s+/).length;
        const tanim = tamCumle(m[2]);
        if (
          tanim &&
          kelimeSayisi <= 4 &&
          !/\b(?:bir|bu|şu|başka|göre|olarak|ancak|fakat|ayrıca|örneğin|kısaca|özetle)\b/iu.test(anahtar) &&
          !KAVRAM_ATLA.has(anahtar) &&
          !bulunan.has(anahtar)
        ) {
          bulunan.set(anahtar, {
            terim,
            tanim,
            konu: k.no,
            kaynak: "kitap",
          });
        }
      }
    }
  }
  return [...bulunan.values()];
}

export const UnitePaketiSemasi = z
  .object({
    ders: z.string(),
    uni: z.string(),
    unite: z.number(),
    baslik: z.string(),
    medyalar: z.array(MedyaSemasi),
    dokum: z.array(SatirSemasi).default([]),
    konular: z.array(KonuTemel),
    kavramlar: z.array(KavramSemasi),
    sorular: z.array(UniteSorusuSemasi).default([]),
  })
  .transform((u) => {
    const kavramlar = eksikKavramlariTamamla(u.konular, u.kavramlar);
    const etkinlikKavramlar = new Map<string, { terim: string; tanim: string }[]>();
    for (const kv of kavramlar) {
      if (kv.kaynak === "etkinlik") {
        const l = etkinlikKavramlar.get(kv.konu) ?? [];
        l.push({ terim: kv.terim, tanim: kv.tanim });
        etkinlikKavramlar.set(kv.konu, l);
      }
    }
    return {
      ...u,
      kavramlar,
      dokum: u.dokum.length ? u.dokum : (u.medyalar[0]?.satirlar ?? []),
      konular: u.konular.map((k) => {
        const metin = k.metin || k.anlatim || "";
        const html =
          k.html ||
          (k.metin
            ? k.metin
                .split("\n")
                .filter((x) => x.trim())
                .map((x) => `<p>${x}</p>`)
                .join("")
            : "");
        const ekKav = etkinlikKavramlar.get(k.no);
        const calisma = k.calisma
          ? {
              ...k.calisma,
              kavramlar: k.calisma.kavramlar?.length ? k.calisma.kavramlar : (ekKav ?? []),
            }
          : undefined;
        return {
          ...k,
          metin,
          html,
          ...(calisma ? { calisma } : {}),
          video: Object.fromEntries(u.medyalar.flatMap((m) => (m.konuAraliklari[k.no] ? [[m.id, m.konuAraliklari[k.no]] as const] : []))),
        };
      }),
    };
  });
export type CalismaUnitePaketi = z.output<typeof UnitePaketiSemasi>;

/**
 * Fast runtime normalizer for pre-built `unite-NN.json` unit packages in the browser.
 * Performs top-level structural checks and applies the same derived fields as `UnitePaketiSemasi`
 * without running deep Zod schema validation across thousands of nested items on throttled mobile CPUs.
 */
export function unitePaketiHazirla(ham: unknown): CalismaUnitePaketi {
  if (!ham || typeof ham !== "object") {
    throw new Error("Invalid unit package payload");
  }
  const u = ham as {
    ders?: string;
    uni?: string;
    unite?: number;
    baslik?: string;
    medyalar?: CalismaMedyasi[];
    dokum?: CalismaSatiri[];
    konular?: (Omit<CalismaKonu, "video" | "html" | "metin"> & { html?: string; metin?: string })[];
    kavramlar?: CalismaKavrami[];
    sorular?: CalismaUniteSorusu[];
  };
  if (
    typeof u.ders !== "string" ||
    typeof u.uni !== "string" ||
    typeof u.unite !== "number" ||
    !Array.isArray(u.konular) ||
    !Array.isArray(u.medyalar) ||
    !Array.isArray(u.kavramlar)
  ) {
    throw new Error("Malformed unit package structure");
  }
  const medyalar = u.medyalar;
  const kavramlar = eksikKavramlariTamamla(u.konular, u.kavramlar);
  const sorular = Array.isArray(u.sorular) ? u.sorular : [];
  const dokum = Array.isArray(u.dokum) && u.dokum.length > 0 ? u.dokum : (medyalar[0]?.satirlar ?? []);

  const etkinlikKavramlar = new Map<string, { terim: string; tanim: string }[]>();
  for (const kv of kavramlar) {
    if (kv.kaynak === "etkinlik") {
      const l = etkinlikKavramlar.get(kv.konu);
      if (l) l.push({ terim: kv.terim, tanim: kv.tanim });
      else etkinlikKavramlar.set(kv.konu, [{ terim: kv.terim, tanim: kv.tanim }]);
    }
  }

  const konular: CalismaKonu[] = u.konular.map((k) => {
    const metin = k.metin || k.anlatim || "";
    const html =
      k.html ||
      (k.metin
        ? k.metin
            .split("\n")
            .filter((x) => x.trim())
            .map((x) => `<p>${x}</p>`)
            .join("")
        : "");
    const ekKav = etkinlikKavramlar.get(k.no);
    const calisma = k.calisma
      ? {
          ...k.calisma,
          kavramlar: k.calisma.kavramlar?.length ? k.calisma.kavramlar : (ekKav ?? []),
        }
      : undefined;
    const video: Record<string, { ilk: number; say: number }> = {};
    for (const m of medyalar) {
      const ar = m.konuAraliklari?.[k.no];
      if (ar) video[m.id] = ar;
    }
    return {
      ...k,
      metin,
      html,
      ...(calisma ? { calisma } : {}),
      video,
    };
  });

  return {
    ders: u.ders,
    uni: u.uni,
    unite: u.unite,
    baslik: u.baslik ?? "",
    medyalar,
    dokum,
    konular,
    kavramlar,
    sorular,
  };
}

/** Index of the line playing at second `sn` (last line whose start is <= sn); -1 before the first. */
export function satirBul(satirlar: { bas: number }[], sn: number): number {
  let lo = 0;
  let hi = satirlar.length - 1;
  let sonuc = -1;
  while (lo <= hi) {
    const orta = (lo + hi) >> 1;
    if (satirlar[orta].bas <= sn + 0.05) {
      sonuc = orta;
      lo = orta + 1;
    } else hi = orta - 1;
  }
  return sonuc;
}

export function saatYaz(sn: number): string {
  const t = Math.max(0, Math.floor(sn));
  const d = Math.floor(t / 60);
  const s = t % 60;
  return `${d}:${String(s).padStart(2, "0")}`;
}
