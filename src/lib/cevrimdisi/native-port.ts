import { dersKimligi } from "./anahtar";
import { metaCoz, type DersHedefi, type DersMeta } from "./sema";

export type YerelAlan = { kullanilan: number; kota: number; kalici: boolean | null };
export interface YerelCevrimdisiPortu {
  version: 1;
  list(): Promise<unknown>;
  download(target: DersHedefi): Promise<unknown>;
  storage(): Promise<unknown>;
}
type Kopru = { isNative?: unknown; offline?: unknown };
const kopru = (): Kopru | undefined => typeof window === "undefined" ? undefined :
  (window as Window & { AONative?: Kopru }).AONative;

/** Incomplete native support must not fall back to a misleading browser CacheStorage download. */
export function yerelUygulama(): boolean {
  const k = kopru();
  try { return typeof k?.isNative === "function" && k.isNative() === true; }
  catch { return false; }
}
export function yerelPort(): YerelCevrimdisiPortu | null {
  if (!yerelUygulama()) return null;
  const p = kopru()?.offline as Partial<YerelCevrimdisiPortu> | undefined;
  return p?.version === 1 && typeof p.list === "function" && typeof p.download === "function" && typeof p.storage === "function"
    ? p as YerelCevrimdisiPortu : null;
}
const kimlik = /^[\w-]+$/;
const kanonikYol = (yol: string, uni: string, ders: string): boolean => /^\/[\w-]+\/[\w-]+\/[\w-]+\/$/.test(yol) && yol.startsWith("/"+uni+"/") && yol.endsWith("/"+ders+"/");
function nativeMeta(ham: unknown): DersMeta {
  const m = metaCoz(ham);
  if (!m || !kimlik.test(m.uni) || !kimlik.test(m.ders) || !m.hash || !m.kabuk ||
      !kanonikYol(m.yol, m.uni, m.ders) ||
      (m.durum === "tamam" && !m.dosyalar.includes(m.yol))) throw new Error("Uygulamanın indirme kaydı doğrulanamadı.");
  return m;
}
export async function yerelListe(p: YerelCevrimdisiPortu): Promise<DersMeta[]> {
  const h = await p.list();
  if (!Array.isArray(h)) throw new Error("Uygulamanın indirme listesi doğrulanamadı.");
  const m = h.map(nativeMeta);
  const ids = new Set(m.map(d => dersKimligi(d.uni,d.ders)));
  if (ids.size !== m.length) throw new Error("Uygulamanın indirme listesinde mükerrer ders var.");
  return m;
}
export async function yerelIndir(p: YerelCevrimdisiPortu, h: DersHedefi): Promise<DersMeta | null> {
  if (!kanonikYol(h.yol,h.uni,h.ders) || !h.hash || !h.kabuk) throw new Error("Dersin indirme adresi doğrulanamadı.");
  const sonuc = await p.download(h);
  if (sonuc === null) return null;
  const m = nativeMeta(sonuc);
  if (m.uni !== h.uni || m.ders !== h.ders || m.hash !== h.hash || m.kabuk !== h.kabuk || m.yol !== h.yol)
    throw new Error("İndirme kaydı istenen dersle uyuşmuyor.");
  return m;
}
export async function yerelDepolama(p: YerelCevrimdisiPortu): Promise<YerelAlan> {
  const h = await p.storage();
  if (!h || typeof h !== "object") throw new Error("Uygulamanın depolama bilgisi doğrulanamadı.");
  const a = h as Partial<YerelAlan>;
  if (typeof a.kullanilan !== "number" || !Number.isFinite(a.kullanilan) || a.kullanilan < 0 ||
      typeof a.kota !== "number" || !Number.isFinite(a.kota) || a.kota < 0 ||
      (a.kalici !== null && typeof a.kalici !== "boolean")) throw new Error("Uygulamanın depolama bilgisi doğrulanamadı.");
  return { kullanilan: a.kullanilan, kota: a.kota, kalici: a.kalici };
}
