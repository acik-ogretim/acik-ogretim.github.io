// Page side of course downloads: reads the version manifests, starts, resumes, updates and deletes downloads,
// and reports storage use. Every change fires CEVRIMDISI_OLAYI on window so lists and buttons redraw.
import { KOK_SURUM_YOLU, dersDosyalari, dersKimligi, uniSurumYolu } from "./anahtar";
import { dersIndir, dersSil, metaOku, metalariListele, metaYaz, type Ilerleme } from "./paket";
import { kokSurumSemasi, uniSurumSemasi, type DersHedefi, type DersMeta, type KokSurum, type UniSurum } from "./sema";

import { yerelDepolama, yerelIndir, yerelListe, yerelPort, yerelUygulama } from "./native-port";

export const CEVRIMDISI_OLAYI = "cevrimdisi:degisti";
export const ILERLEME_OLAYI = "cevrimdisi:ilerleme";
/** "1" forces downloads to run in the page even where Background Fetch exists (tests, and after a failed one). */
export const ON_PLAN_ANAHTARI = "cevrimdisi-on-plan";
export const YILDIZLI_ANAHTARI = "cevrimdisi-yildizli";

export type IlerlemeOlayi = Ilerleme & { kimlik: string; arkaPlan: boolean };
export type DersDurumu = "yok" | "iniyor" | "yarim" | "hazir" | "guncelleme";

export const destekVar = (): boolean => yerelUygulama() ? yerelPort() !== null : typeof caches !== "undefined" && "serviceWorker" in navigator;
/** Native v1 has no delete or persistence prompt operation; only hide unsupported controls. */
export const silmeDestegi = (): boolean => !yerelUygulama();
export const tarayiciDepolamasi = (): boolean => !yerelUygulama();

const yay = () => window.dispatchEvent(new CustomEvent(CEVRIMDISI_OLAYI));
const ilerlemeYay = (d: IlerlemeOlayi) => window.dispatchEvent(new CustomEvent<IlerlemeOlayi>(ILERLEME_OLAYI, { detail: d }));

function depoOku(anahtar: string): string | null {
  try {
    return localStorage.getItem(anahtar);
  } catch {
    return null;
  }
}

// ---- Version manifests (always from the network; the worker never stores them) ----

let kokSozu: Promise<KokSurum | null> | null = null;
const uniSozleri = new Map<string, Promise<UniSurum | null>>();

async function jsonGetir<T>(yol: string, coz: (v: unknown) => T | null): Promise<T | null> {
  if (!navigator.onLine) return null;
  try {
    const r = await fetch(yol, { cache: "no-cache" });
    return r.ok ? coz(await r.json()) : null;
  } catch {
    return null;
  }
}

export function kokSurum(): Promise<KokSurum | null> {
  if (!kokSozu) {
    const yeni = jsonGetir(KOK_SURUM_YOLU, (v) => {
      const s = kokSurumSemasi.safeParse(v);
      return s.success ? s.data : null;
    });
    kokSozu = yeni;
    void yeni.then((v) => { if (!v && kokSozu === yeni) kokSozu = null; });
  }
  return kokSozu;
}

export function uniSurum(uni: string): Promise<UniSurum | null> {
  let s = uniSozleri.get(uni);
  if (!s) {
    s = jsonGetir(uniSurumYolu(uni), (v) => {
      const p = uniSurumSemasi.safeParse(v);
      return p.success ? p.data : null;
    });
    uniSozleri.set(uni, s);
    const yeni = s;
    void yeni.then((v) => { if (!v && uniSozleri.get(uni) === yeni) uniSozleri.delete(uni); });
  }
  return s;
}

/** Forgets the fetched manifests (tests and the "Güncellemeleri denetle" button). */
export function surumleriUnut(): void {
  kokSozu = null;
  uniSozleri.clear();
}

export async function hedefBul(uni: string, ders: string, ad?: string): Promise<DersHedefi | null> {
  const [kok, u] = await Promise.all([kokSurum(), uniSurum(uni)]);
  const satir = u?.dersler[ders];
  if (!kok || !satir || (yerelUygulama() && u?.uni !== uni)) return null;
  return { uni, ders, yol: satir[0], hash: satir[1], boyut: satir[2], kabuk: kok.kabuk, ad, uniAd: kok.uniler[uni]?.ad };
}

// ---- Downloads ----

const suren = new Map<string, Promise<DersMeta | null>>();

export const indiriliyorMu = (uni: string, ders: string): boolean => suren.has(dersKimligi(uni, ders));
/** A foreground course download must never be interrupted by a page reload. */
export const indirmeSuruyor = (): boolean => suren.size > 0;

type BgKayit = EventTarget & { id: string; downloaded: number; abort(): Promise<boolean> };
type BgYonetici = {
  fetch(id: string, istekler: string[], s: { title: string; icons?: { src: string; sizes: string; type: string }[] }): Promise<BgKayit>;
  get(id: string): Promise<BgKayit | undefined>;
};

async function arkaPlanYoneticisi(): Promise<BgYonetici | null> {
  if (depoOku(ON_PLAN_ANAHTARI) === "1" || !("serviceWorker" in navigator)) return null;
  const kayit = (await navigator.serviceWorker.getRegistration()) as (ServiceWorkerRegistration & { backgroundFetch?: BgYonetici }) | undefined;
  return kayit?.active && kayit.backgroundFetch ? kayit.backgroundFetch : null;
}

/** Waits for the worker to report the end of a Background Fetch. */
function arkaPlanBekle(uni: string, ders: string): Promise<boolean> {
  return new Promise((coz) => {
    const dinle = (e: MessageEvent) => {
      const m = e.data as { tur?: string; uni?: string; ders?: string } | null;
      if (m?.uni !== uni || m.ders !== ders) return;
      if (m.tur === "indirme-bitti" || m.tur === "indirme-kesildi") {
        navigator.serviceWorker.removeEventListener("message", dinle);
        coz(m.tur === "indirme-bitti");
      }
    };
    navigator.serviceWorker.addEventListener("message", dinle);
  });
}

async function arkaPlandaIndir(h: DersHedefi, bg: BgYonetici): Promise<DersMeta | null> {
  const kimlik = dersKimligi(h.uni, h.ders);
  const onceki = await metaOku(h.uni, h.ders);
  // The worker reads the target from this record when the files arrive.
  await metaYaz({
    v: 1,
    uni: h.uni,
    ders: h.ders,
    ad: h.ad ?? onceki?.ad ?? h.ders,
    uniAd: h.uniAd ?? onceki?.uniAd,
    yol: h.yol,
    hash: h.hash,
    kabuk: h.kabuk,
    boyut: h.boyut,
    tarih: new Date().toISOString(),
    durum: "yarim",
    dosyalar: onceki?.dosyalar ?? [],
    varliklar: onceki?.varliklar ?? [],
  });
  const d = dersDosyalari(h.yol, h.uni, h.ders);
  const id = `ders:${kimlik}`;
  const bitis = arkaPlanBekle(h.uni, h.ders);
  const kayit =
    (await bg.get(id)) ??
    (await bg.fetch(id, [d.sayfa, d.veri, d.materyal, d.paket], {
      title: `${h.ad ?? h.ders} indiriliyor`,
      icons: [{ src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" }],
    }));
  kayit.addEventListener("progress", () => ilerlemeYay({ kimlik, alinan: Math.min(kayit.downloaded, h.boyut), toplam: h.boyut, arkaPlan: true }));
  // Some browsers accept a Background Fetch but never start it (no permission, no download UI).
  // If nothing arrives within the grace period, cancel it so the caller downloads in the page instead.
  const takildi = new Promise<never>((_, reddet) => {
    const t = setTimeout(() => {
      if (kayit.downloaded > 0) return;
      void kayit.abort?.();
      reddet(new Error("arka-plan-baslamadi"));
    }, ARKA_PLAN_BEKLEME_MS);
    void bitis.finally(() => clearTimeout(t));
  });
  return (await Promise.race([bitis, takildi])) ? metaOku(h.uni, h.ders) : null;
}

/** Background Fetch only pays off for big packages; small ones finish faster in the page. */
const ARKA_PLAN_ESIGI = 20 * 1024 * 1024;
const ARKA_PLAN_BEKLEME_MS = 10_000;

/**
 * Downloads a course (or resumes / updates it). Uses Background Fetch where the browser has it, so the
 * download survives closing the page; otherwise downloads in the page and resumes on the next call.
 */
export function indir(uni: string, ders: string, ad?: string, secenek: { otomatik?: boolean; guvenli?: () => Promise<boolean> } = {}): Promise<DersMeta | null> {
  const kimlik = dersKimligi(uni, ders);
  const var_ = suren.get(kimlik);
  if (var_) return var_;
  const is = (async () => {
    const h = await hedefBul(uni, ders, ad);
    if (!h) throw new Error("Bu ders şu an indirilemiyor. Bağlantını denetleyip yeniden dene.");
    ilerlemeYay({ kimlik, alinan: 0, toplam: h.boyut, arkaPlan: false });
    if (secenek.guvenli && !(await secenek.guvenli())) return null;
    if (yerelUygulama()) {
      const p = yerelPort();
      if (!p) throw new Error("Uygulamanın çevrimdışı desteği henüz hazır değil.");
      return yerelIndir(p, h);
    }
    // Automatic refreshes are guarded foreground operations; explicit downloads may use Background Fetch.
    const bg = !secenek.otomatik && h.boyut >= ARKA_PLAN_ESIGI ? await arkaPlanYoneticisi().catch(() => null) : null;
    if (bg) {
      try {
        const m = await arkaPlandaIndir(h, bg);
        if (m?.durum === "tamam") return m;
      } catch {
        // Background Fetch refused (quota, permission): continue in the page below
      }
    }
    return dersIndir(h, { ilerleme: (i) => ilerlemeYay({ kimlik, ...i, arkaPlan: false }), oncekiKoru: secenek.otomatik, guvenli: secenek.guvenli });
  })();
  const izle = is.finally(() => {
    suren.delete(kimlik);
    yay();
    // Assets of older builds that no download needs any more can go now.
    if (!yerelUygulama()) navigator.serviceWorker?.controller?.postMessage({ tur: "buda" });
  });
  suren.set(kimlik, izle);
  yay();
  return izle;
}

export async function sil(uni: string, ders: string): Promise<void> {
  await dersSil(uni, ders);
  navigator.serviceWorker?.controller?.postMessage({ tur: "buda" });
  yay();
}

export async function hepsiniSil(): Promise<void> {
  for (const m of await metalariListele()) await dersSil(m.uni, m.ders);
  navigator.serviceWorker?.controller?.postMessage({ tur: "buda" });
  yay();
}

export const listele = async (): Promise<DersMeta[]> => {
  const p = yerelPort();
  const kayitlar = p ? await yerelListe(p) : destekVar() ? await metalariListele() : [];
  return kayitlar.sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
};
export async function dersMetaOku(uni: string, ders: string): Promise<DersMeta | null> {
  if (yerelUygulama()) {
    const p = yerelPort();
    if (!p) throw new Error("Uygulamanın çevrimdışı desteği henüz hazır değil.");
    return (await yerelListe(p)).find(m => m.uni === uni && m.ders === ders) ?? null;
  }
  return metaOku(uni, ders);
}

/** State of one stored course against the current manifest ("guncelleme" needs the network). */
export async function durum(m: DersMeta | null, uni: string, ders: string): Promise<DersDurumu> {
  if (indiriliyorMu(uni, ders)) return "iniyor";
  if (!m) return "yok";
  if (m.durum === "yarim") return "yarim";
  const u = await uniSurum(uni);
  const satir = u?.dersler[ders];
  return satir && satir[1] !== m.hash ? "guncelleme" : "hazir";
}

/** Stored courses whose content changed on the site. */
export async function guncellikDenetle(): Promise<{ guncellemeler: Set<string>; dogrulanamayan: number; eksik: number }> {
  const sonuc = new Set<string>();
  let dogrulanamayan = 0, eksik = 0;
  const denetlenen = new Map<string, Promise<UniSurum | null>>();
  for (const m of await listele()) {
    if (m.durum === "yarim" || indiriliyorMu(m.uni, m.ders)) { eksik++; continue; }
    if (!denetlenen.has(m.uni)) denetlenen.set(m.uni, uniSurum(m.uni));
    const satir = (await denetlenen.get(m.uni))?.dersler[m.ders];
    if (!satir) dogrulanamayan++;
    else if (satir[1] !== m.hash) sonuc.add(dersKimligi(m.uni, m.ders));
  }
  return { guncellemeler: sonuc, dogrulanamayan, eksik };
}
export async function guncellemeler(): Promise<Set<string>> {
  return (await guncellikDenetle()).guncellemeler;
}

export type TopluIlerleme = { yapilan: number; toplam: number; ad: string };
export type TopluSonuc = { guncellenen: number; hata: number };

/** Re-downloads every stored course whose content changed on the site, one after the other. Courses that are current are left alone. */
export async function hepsiniGuncelle(ilerleme?: (i: TopluIlerleme) => void): Promise<TopluSonuc> {
  const hedefler: DersMeta[] = [];
  for (const m of await listele()) if ((await durum(m, m.uni, m.ders)) === "guncelleme") hedefler.push(m);
  const sonuc: TopluSonuc = { guncellenen: 0, hata: 0 };
  for (const [i, m] of hedefler.entries()) {
    ilerleme?.({ yapilan: i, toplam: hedefler.length, ad: m.ad });
    const bitti = await indir(m.uni, m.ders, m.ad).catch(() => null);
    if (bitti?.durum === "tamam") sonuc.guncellenen++;
    else sonuc.hata++;
  }
  ilerleme?.({ yapilan: hedefler.length, toplam: hedefler.length, ad: "" });
  return sonuc;
}

const OTO_ANAHTARI = "cevrimdisi-oto-";

/**
 * Called when a stored course's own page opens online: a newer version on the site is downloaded in the
 * background. Tried once per session per course so a failing download does not loop on every visit.
 * Resolves true when the copy was refreshed.
 */
export async function acilinceGuncelle(uni: string, ders: string, ad?: string, guvenli?: () => Promise<boolean>): Promise<boolean> {
  if (!guvenli || !(await guvenli()) || !destekVar() || !navigator.onLine || indiriliyorMu(uni, ders)) return false;
  const anahtar = OTO_ANAHTARI + dersKimligi(uni, ders);
  try {
    if (sessionStorage.getItem(anahtar)) return false;
    const m = await dersMetaOku(uni, ders);
    if ((await durum(m, uni, ders)) !== "guncelleme") return false;
    sessionStorage.setItem(anahtar, "1");
  } catch {
    return false;
  }
  const bitti = await indir(uni, ders, ad, { otomatik: true, guvenli }).catch(() => null);
  return bitti?.durum === "tamam";
}

/**
 * Housekeeping while online: resumes unfinished downloads, quietly refreshes courses whose content is the
 * same but whose scripts belong to an older build, and keeps starred courses stored when the learner asked for it.
 */
export async function bakim(guvenli: () => Promise<boolean>): Promise<void> {
  if (!destekVar() || !navigator.onLine || !(await guvenli())) return;
  const kok = await kokSurum();
  if (!kok) return;
  for (const m of await listele()) {
    if (!(await guvenli())) return;
    const satir = (await uniSurum(m.uni))?.dersler[m.ders];
    if (!satir) continue;
    if (m.durum === "yarim" || satir[1] !== m.hash || m.kabuk !== kok.kabuk) {
      await indir(m.uni, m.ders, m.ad, { otomatik: true, guvenli }).catch(() => null);
    }
  }
  if (depoOku(YILDIZLI_ANAHTARI) === "1" && await guvenli()) await yildizlilariTut(guvenli).catch(() => null);
}

type Favori = { id?: unknown; uniId?: unknown; name?: unknown };

/** Downloads every starred course that is missing, unfinished or changed. */
export async function yildizlilariTut(guvenli?: () => Promise<boolean>): Promise<number> {
  let favoriler: Favori[] = [];
  try {
    const v = JSON.parse(depoOku("favorite-courses") ?? "[]") as unknown;
    favoriler = Array.isArray(v) ? (v as Favori[]) : [];
  } catch {
    favoriler = [];
  }
  let sayi = 0;
  for (const f of favoriler) {
    if (guvenli && !(await guvenli())) break;
    if (typeof f.id !== "string" || typeof f.uniId !== "string") continue;
    const m = await dersMetaOku(f.uniId, f.id);
    const d = await durum(m, f.uniId, f.id);
    if (d === "yok" || d === "yarim" || d === "guncelleme") {
      const sonuc = await indir(f.uniId, f.id, typeof f.name === "string" ? f.name : undefined, guvenli ? { otomatik: true, guvenli } : {}).catch(() => null);
      if (sonuc?.durum === "tamam") sayi++;
    }
  }
  return sayi;
}

// ---- Storage ----

export type Alan = { kullanilan: number; kota: number; kalici: boolean | null };

export async function alan(): Promise<Alan> {
  if (yerelUygulama()) {
    const p = yerelPort();
    if (!p) throw new Error("Uygulamanın çevrimdışı desteği henüz hazır değil.");
    return yerelDepolama(p);
  }
  const st = navigator.storage;
  const tahmin = st?.estimate ? await st.estimate().catch(() => ({}) as StorageEstimate) : ({} as StorageEstimate);
  const kalici = st?.persisted ? await st.persisted().catch(() => null) : null;
  return { kullanilan: tahmin.usage ?? 0, kota: tahmin.quota ?? 0, kalici };
}

/** Asks the browser to keep this site's storage under pressure. Chrome decides without a prompt; Safari by heuristics. */
export async function kaliciIste(): Promise<boolean> {
  return navigator.storage?.persist ? navigator.storage.persist().catch(() => false) : false;
}
