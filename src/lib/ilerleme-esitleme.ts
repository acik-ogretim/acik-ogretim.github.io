// Shared, opt-in progress synchronization. Account authentication and atomic persistent storage
// belong to host adapters; this module never sends a manual backup or reads browser secrets.
import { z } from "zod";
import { CevapSema, YerSema, KALDIGIN_YER_ANAHTARI } from "./calisma-durumu";
import { VURGU_ONEKI, VurguSemasi } from "./calisma-odasi/vurgu";
import { YILDIZ_ONEKI, YildizSemasi } from "./calisma-odasi/yildiz";
import { UNIVERSITE_YILDIZ_ANAHTARI } from "./universite-yildiz";
import { yukle, type Yedek } from "./yedek";

export type Kayitlar = Record<string, string>;
export type IlerlemeKapsami = { dersler: ReadonlySet<string>; universiteler: ReadonlySet<string> };
const kimlik = z.string().regex(/^[\w-]+$/);
const soru = z.string().min(1).max(300).refine(s => !["__proto__", "constructor", "prototype"].includes(s));
const favorite = z.object({ uniId: kimlik, deptId: kimlik, id: kimlik, name: z.string().max(300).optional(), code: z.string().max(100).optional() }).strict();
const zarfCevap = z.object({ surum: z.literal(1), cevaplar: z.record(soru, CevapSema.strict()) }).strict();
const zarfYer = z.object({ surum: z.literal(2), dersler: z.record(z.string().regex(/^[\w-]+\/[\w-]+$/), YerSema) }).strict();

export function izinliIlerlemeAnahtari(k: string, kapsam: IlerlemeKapsami): boolean {
  if ([KALDIGIN_YER_ANAHTARI, UNIVERSITE_YILDIZ_ANAHTARI, "favorite-courses"].includes(k)) return true;
  for (const d of kapsam.dersler) {
    const ek = d.replace("/", "-");
    if (k === "quiz-progress-" + ek || k === "quiz-progress-" + d || k === "cevaplar-" + ek ||
        k === YILDIZ_ONEKI + ek || k === VURGU_ONEKI + ek) return true;
  }
  return false;
}
function temizDeger(k: string, v: string, kapsam: IlerlemeKapsami): string {
  const h: unknown = JSON.parse(v);
  if (k === UNIVERSITE_YILDIZ_ANAHTARI) return JSON.stringify(z.array(kimlik.refine(id => kapsam.universiteler.has(id))).parse(h));
  if (k === "favorite-courses") return JSON.stringify(z.array(favorite.refine(x => kapsam.dersler.has(x.uniId + "/" + x.id))).parse(h));
  if (k === KALDIGIN_YER_ANAHTARI) {
    const yer = zarfYer.parse(h);
    if (!Object.keys(yer.dersler).every(d => kapsam.dersler.has(d))) throw new Error("Unknown course");
    return JSON.stringify(yer);
  }
  if (k.startsWith("quiz-progress-")) return JSON.stringify(z.record(soru, z.array(z.boolean()).max(2)).parse(h));
  if (k.startsWith("cevaplar-")) return JSON.stringify(zarfCevap.parse(h));
  if (k.startsWith(VURGU_ONEKI)) return JSON.stringify(z.array(VurguSemasi.strict()).parse(h));
  if (k.startsWith(YILDIZ_ONEKI)) return JSON.stringify(z.array(YildizSemasi.strict()).parse(h));
  throw new Error("Unexpected progress key");
}
function temizKayitlar(h: unknown, kapsam: IlerlemeKapsami, kati: boolean): Kayitlar {
  const parsed = z.record(z.string(), z.string()).parse(h);
  const out: Kayitlar = Object.create(null);
  for (const k of Object.keys(parsed).sort()) {
    if (!izinliIlerlemeAnahtari(k, kapsam)) {
      if (kati) throw new Error("Unexpected progress key");
      continue;
    }
    try { out[k] = temizDeger(k, parsed[k], kapsam); }
    catch (e) { if (kati) throw e; }
  }
  return out;
}
/** Only validated progress keys are copied; manual backup remains a separate operation. */
export function ilerlemeKayitlari(depo: Pick<Storage, "length" | "key" | "getItem">, kapsam: IlerlemeKapsami): Kayitlar {
  const ham: Kayitlar = Object.create(null);
  for (let i = 0; i < depo.length; i++) {
    const k = depo.key(i);
    if (!k || !izinliIlerlemeAnahtari(k, kapsam)) continue;
    const v = depo.getItem(k);
    if (v !== null) ham[k] = v;
  }
  return temizKayitlar(ham, kapsam, false);
}
function hafiza(kayitlar: Kayitlar): Storage {
  const m = new Map(Object.entries(kayitlar));
  return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null,
    setItem: (k,v) => { m.set(k,v); }, removeItem: k => { m.delete(k); }, clear: () => m.clear() };
}
function yedek(kayitlar: Kayitlar): Yedek { return { surum: 1, tarih: "1970-01-01T00:00:00.000Z", kayitlar }; }
function birlesim(yerel: Kayitlar, uzak: Kayitlar, taban: Kayitlar | null, k: IlerlemeKapsami): Kayitlar {
  const depo = hafiza(yerel);
  yukle(yedek(uzak), depo, taban === null ? null : yedek(taban));
  const sonuc: Kayitlar = Object.create(null);
  for (let i = 0; i < depo.length; i++) {
    const key = depo.key(i);
    if (key !== null) sonuc[key] = depo.getItem(key)!;
  }
  return temizKayitlar(sonuc, k, true);
}
const ayni = (a: Kayitlar, b: Kayitlar) => JSON.stringify(a) === JSON.stringify(b);
export type UzakIlerleme = { hesap: string; surum: string | null; kayitlar: Kayitlar };
export type Bekleyen = { makbuz: string; tabanSurum: string | null; kayitlar: Kayitlar };
export type YerelIlerleme = { revizyon: number; kayitlar: Kayitlar; taban: UzakIlerleme | null; bekleyen: Bekleyen | null };
export interface IlerlemeDeposu {
  oku(hesap: string): Promise<YerelIlerleme>;
  /** All local edits and sync transitions MUST share the account-specific atomic revision. */
  degistir(hesap: string, onceki: number, yeni: YerelIlerleme): Promise<boolean>;
}
export interface IlerlemeTasiyici {
  oku(hesap: string): Promise<unknown>;
  /** CAS + receipt dedupe: identical receipt must replay its original outcome even after timeout. */
  yaz(hesap: string, bekleyen: Bekleyen): Promise<{ kabul: boolean; uzak: unknown }>;
}
export type IlerlemeOturumu = { hesap: string; izin: true; gecerli: () => boolean };
const uzakSema = z.object({ hesap: z.string().min(1), surum: z.string().min(1).nullable(), kayitlar: z.unknown() }).strict();
function uzakDogrula(h: unknown, hesap: string, k: IlerlemeKapsami): UzakIlerleme {
  const u = uzakSema.parse(h);
  if (u.hesap !== hesap) throw new Error("Account mismatch");
  return { ...u, kayitlar: temizKayitlar(u.kayitlar, k, true) };
}
/** One bounded sync attempt, safe to retry on foreground/reconnect. No transport for guests. */
export async function ilerlemeEsitle(o: IlerlemeOturumu | null, kapsam: IlerlemeKapsami, depo: IlerlemeDeposu,
  tasiyici: IlerlemeTasiyici, makbuzUret: () => string = () => crypto.randomUUID()): Promise<"misafir" | "esitlendi" | "bekliyor"> {
  if (o?.izin !== true || !o.gecerli()) return "misafir";
  const h = o.hesap;
  const gecerli = () => o.gecerli();
  const durumYaz = (d: YerelIlerleme, y: Omit<YerelIlerleme, "revizyon">) =>
    gecerli() ? depo.degistir(h, d.revizyon, { ...y, revizyon: d.revizyon + 1 }) : Promise.resolve(false);
  // Persist receipt before upload. A timeout leaves it unchanged, including across process restarts.
  for (let deneme = 0; deneme < 8 && gecerli(); deneme++) {
    const d = await depo.oku(h);
    if (!gecerli()) break;
    const yerel = temizKayitlar(d.kayitlar, kapsam, true);
    const taban = d.taban === null ? null : uzakDogrula(d.taban, h, kapsam);
    if (d.bekleyen) {
      const b = { ...d.bekleyen, kayitlar: temizKayitlar(d.bekleyen.kayitlar, kapsam, true) };
      const cevap = await tasiyici.yaz(h, b);
      const u = uzakDogrula(cevap.uzak, h, kapsam);
      if (cevap.kabul && !ayni(b.kayitlar, u.kayitlar)) throw new Error("Receipt content mismatch");
      if (!gecerli()) break;
      // A learner may have edited while the request was in flight. Never overwrite that edit.
      const yeni = birlesim(yerel, u.kayitlar, cevap.kabul ? b.kayitlar : taban?.kayitlar ?? null, kapsam);
      const bekleyen = ayni(yeni, u.kayitlar) ? null : { makbuz: makbuzUret(), tabanSurum: u.surum, kayitlar: yeni };
      if (!await durumYaz(d, { kayitlar: yeni, taban: u, bekleyen })) continue;
      if (bekleyen === null) return "esitlendi";
      continue;
    }
    const u = uzakDogrula(await tasiyici.oku(h), h, kapsam);
    if (!gecerli()) break;
    const yeni = birlesim(yerel, u.kayitlar, taban?.kayitlar ?? null, kapsam);
    const bekleyen = ayni(yeni, u.kayitlar) ? null : { makbuz: makbuzUret(), tabanSurum: u.surum, kayitlar: yeni };
    if (!await durumYaz(d, { kayitlar: yeni, taban: u, bekleyen })) continue;
    if (bekleyen === null) return "esitlendi";
  }
  return "bekliyor";
}
