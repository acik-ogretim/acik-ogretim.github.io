// Downloads one course into the course cache. Runs in the page (foreground download with a progress bar)
// and in the service worker (after a Background Fetch finishes). Resumable: the metadata record is written
// as "yarim" first and lists every stored file, so a later call with the same hash skips what is already there.
import {
  ONBELLEK,
  PAKET_AG_BASLIGI,
  dersDosyalari,
  dersYolu,
  metaYolu,
  paketDosyaYolu,
  parcaBagimliliklari,
  sayfaVarliklari,
  sayfadanDersAdi,
} from "./anahtar";
import { metaCoz, type DersHedefi, type DersMeta } from "./sema";

export type Ilerleme = { alinan: number; toplam: number };

/** Small storage contract shared by CacheStorage and the native file adapter.
 * Cache names isolate the course, build assets and temporary update/rollback records.
 * Keys are absolute Request URLs, and match must return an independently readable response.
 */
export interface PaketOnbellek {
  match(yol: string | Request): Promise<Response | undefined>;
  put(yol: string, yanit: Response): Promise<void>;
  delete(yol: string): Promise<boolean>;
  keys(): Promise<readonly Request[]>;
}
export interface PaketDeposu {
  open(ad: string): Promise<PaketOnbellek>;
  delete(ad: string): Promise<boolean>;
}
export type PaketAg = (yol: string, secenek?: RequestInit) => Promise<Response>;

export type IndirmeSecenek = {
  /** The existing algorithm works against either browser storage or a host-owned persistent file port. */
  depo?: PaketDeposu;
  ag?: PaketAg;
  ilerleme?: (i: Ilerleme) => void;
  sinyal?: AbortSignal;
  /** Responses already fetched elsewhere (Background Fetch records), keyed by path. */
  hazir?: Map<string, Response>;
  /** Automatic refresh only: keep a complete old package until all new files are verified. */
  oncekiKoru?: boolean;
  /** Re-check the foreground / other-window guard before publishing an automatic update. */
  guvenli?: () => Promise<boolean>;
};

/** Compare decoded bytes, not HTTP length; old manifests without a hash keep legacy behavior. */
async function icerikEslesiyor(r: Response, sha256: string): Promise<boolean> {
  if (!globalThis.crypto?.subtle || !/^[a-f0-9]{64}$/.test(sha256)) return false;
  const hash = await crypto.subtle.digest("SHA-256", await r.clone().arrayBuffer());
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("") === sha256;
}

const JSON_BASLIK = { "Content-Type": "application/json" };

export async function metaOku(uni: string, ders: string, depo: PaketDeposu = caches): Promise<DersMeta | null> {
  const c = await depo.open(ONBELLEK.ders);
  const r = await c.match(metaYolu(uni, ders));
  if (!r) return null;
  try {
    return metaCoz(await r.json());
  } catch {
    return null;
  }
}

export async function metaYaz(meta: DersMeta, depo: PaketDeposu = caches): Promise<void> {
  const c = await depo.open(ONBELLEK.ders);
  await c.put(metaYolu(meta.uni, meta.ders), new Response(JSON.stringify(meta), { headers: JSON_BASLIK }));
}

/** Reads a response body while counting bytes, then returns an equivalent response that can be stored. */
async function sayarakOku(yanit: Response, say: (n: number) => void, sinyal?: AbortSignal): Promise<Response> {
  const govde = yanit.body;
  if (!govde) return yanit;
  const okuyucu = govde.getReader();
  const parcalar: Uint8Array[] = [];
  for (;;) {
    if (sinyal?.aborted) {
      await okuyucu.cancel();
      throw new DOMException("İndirme durduruldu", "AbortError");
    }
    const { done, value } = await okuyucu.read();
    if (done) break;
    parcalar.push(value);
    say(value.byteLength);
  }
  const basliklar = new Headers(yanit.headers);
  // The stored copy is already decoded; a leftover length or encoding header would describe the network bytes.
  basliklar.delete("content-length");
  basliklar.delete("content-encoding");
  return new Response(new Blob(parcalar as BlobPart[]), { status: yanit.status, statusText: yanit.statusText, headers: basliklar });
}

async function getir(yol: string, s: IndirmeSecenek, say: (n: number) => void): Promise<Response> {
  const hazir = s.hazir?.get(yol);
  const yanit = hazir ?? (await (s.ag ?? fetch)(yol, { cache: "no-cache", signal: s.sinyal, headers: { [PAKET_AG_BASLIGI]: "1" } }));
  if (!yanit.ok) throw new Error(`${yol}: ${yanit.status}`);
  return sayarakOku(yanit, say, s.sinyal);
}

/** Every /_astro/ file the page needs: the ones its HTML names plus their relative imports, read from cache or network. */
async function varliklariTopla(baslangic: string[], s: IndirmeSecenek): Promise<string[]> {
  const varlik = await (s.depo ?? caches).open(ONBELLEK.varlik);
  const gorulen = new Set<string>();
  const sira = [...baslangic];
  while (sira.length) {
    const yol = sira.shift() as string;
    if (gorulen.has(yol)) continue;
    gorulen.add(yol);
    let r = await varlik.match(yol);
    if (!r) {
      const ag = await (s.ag ?? fetch)(yol, { signal: s.sinyal });
      if (!ag.ok) throw new Error(`${yol}: ${ag.status}`);
      await varlik.put(yol, ag.clone());
      r = ag;
    }
    if (/\.m?js$/.test(yol)) for (const b of parcaBagimliliklari(await r.text())) if (!gorulen.has(b)) sira.push(b);
  }
  return [...gorulen];
}

/**
 * Downloads (or resumes) a course. Progress counts decoded body bytes against the manifest size,
 * so the percentage reaches 100 when the last file is in.
 */
export async function dersIndir(h: DersHedefi, s: IndirmeSecenek = {}): Promise<DersMeta> {
  const depo = s.depo ?? caches;
  const c = await depo.open(ONBELLEK.ders);
  const dosya = dersDosyalari(h.yol, h.uni, h.ders);
  const onceki = await metaOku(h.uni, h.ders, depo);
  // Same content as a stopped download: keep what is stored. A new hash starts from the page again.
  const devam = onceki && onceki.hash === h.hash ? new Set(onceki.dosyalar) : new Set<string>();
  // A temporary cache is not a second content store: it holds only changed responses until commit.
  // No existing metadata or ready files are changed if a network/hash check fails.
  const geciciAd = s.oncekiKoru && onceki?.durum === "tamam"
    ? `ao-gecici-ders-${h.uni}-${h.ders}-${Date.now()}-${Math.random().toString(36).slice(2)}` : null;
  const gecici = geciciAd ? await depo.open(geciciAd) : null;
  const degisenler = new Set<string>();
  const meta: DersMeta = {
    v: 1,
    uni: h.uni,
    ders: h.ders,
    ad: h.ad ?? onceki?.ad ?? h.ders,
    uniAd: h.uniAd ?? onceki?.uniAd,
    yol: dosya.sayfa,
    hash: h.hash,
    kabuk: h.kabuk,
    boyut: h.boyut,
    tarih: new Date().toISOString(),
    durum: "yarim",
    // Files already in the cache stay listed (an update overwrites them one by one), so deleting finds them all.
    dosyalar: [...(onceki?.dosyalar ?? [])],
    varliklar: [...(onceki?.varliklar ?? [])],
  };
  let alinan = 0;
  const toplam = Math.max(1, h.boyut);
  const say = (n: number) => {
    alinan += n;
    s.ilerleme?.({ alinan: Math.min(alinan, toplam), toplam });
  };
  const kaydet = async (yol: string, r: Response) => {
    await (gecici ?? c).put(yol, r);
    if (!meta.dosyalar.includes(yol)) meta.dosyalar.push(yol);
    if (gecici) degisenler.add(yol);
    else await metaYaz(meta, depo);
  };
  try {
  // Manual / partial downloads retain the existing resumable behavior.
  if (!gecici) await metaYaz(meta, depo);

  // 1. The page: always fetched (it names the images and the scripts of this build).
  const sayfa = await getir(dosya.sayfa, s, say);
  const html = await sayfa.clone().text();
  meta.ad = h.ad ?? sayfadanDersAdi(html) ?? meta.ad;
  await kaydet(dosya.sayfa, sayfa);

  // 2. Chat and reading data, then the materials page (a course without one is still complete).
  for (const [yol, zorunlu] of [[dosya.veri, true], [dosya.materyal, false]] as const) {
    if (devam.has(yol) && (await c.match(yol))) continue;
    try {
      await kaydet(yol, await getir(yol, s, say));
    } catch (e) {
      if (zorunlu || (e instanceof DOMException && e.name === "AbortError")) throw e;
    }
  }

  // 2b. The study room (Zeki, 4 Dec 2026: offline the course opened but its study room did not): its page, the manifest
  // the page names and every unit file the manifest lists. A course without a study room (404) is still complete.
  const calismaMetni: string[] = [];
  const calismaYolu = `${dosya.sayfa}calisma/`;
  let calismaSayfa: Response | undefined;
  try {
    calismaSayfa = await getir(calismaYolu, s, say);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
  }
  if (calismaSayfa) {
    const calismaHtml = await calismaSayfa.clone().text();
    await kaydet(calismaYolu, calismaSayfa);
    calismaMetni.push(calismaHtml);
    // Only same-course static HTML marked by the generated study page is downloadable.
    const ekOnek = `/calisma/${h.uni}/${h.ders}/`;
    for (const [, ekYol] of calismaHtml.matchAll(/data-calisma-ek="([^"]+)"/g)) {
      if (!ekYol.startsWith(ekOnek) || !/^[a-z0-9-]+\.html$/.test(ekYol.slice(ekOnek.length))) continue;
      if (devam.has(ekYol) && (await c.match(ekYol))) continue;
      await kaydet(ekYol, await getir(ekYol, s, say));
    }
    const manifestYolu = /id="co-veri"[^>]*data-src="([^"]+)"/.exec(calismaHtml)?.[1];
    if (manifestYolu) {
      const m = await getir(manifestYolu, s, say);
      const uniteler = ((await m.clone().json()) as { uniteler?: { adres?: unknown; sha256?: string }[] }).uniteler ?? [];
      await kaydet(manifestYolu, m);
      for (const u of uniteler) {
        if (typeof u.adres !== "string") continue;
        let r = (devam.has(u.adres) || u.sha256) ? await c.match(u.adres) : undefined;
        if (r && u.sha256 && !(await icerikEslesiyor(r, u.sha256))) r = undefined;
        if (!r) {
          r = await getir(u.adres, s, say);
          if (u.sha256 && globalThis.crypto?.subtle && !(await icerikEslesiyor(r, u.sha256))) {
            throw new Error(`Çalışma odası paketi güncelleniyor, yeniden deneyin: ${u.adres}`);
          }
          await kaydet(u.adres, r.clone());
        } else if (!meta.dosyalar.includes(u.adres)) {
          meta.dosyalar.push(u.adres);
        }
        calismaMetni.push(await r.text());
      }
    }
  }

  // 3. Question files of the course package: the index names the unit files; the page draws its cards from them.
  const paketYollari: string[] = [];
  const indeksYolu = dosya.paket;
  let indeks: Response | undefined;
  if (devam.has(indeksYolu) && (await c.match(indeksYolu))) indeks = await c.match(indeksYolu);
  else {
    indeks = await getir(indeksYolu, s, say);
    await kaydet(indeksYolu, indeks.clone());
  }
  const dosyaListesi = ((await indeks?.json()) as { dosyalar?: { yol?: string; sha256?: string }[] } | undefined)?.dosyalar ?? [];
  const resimMetni: string[] = [html, ...calismaMetni];
  for (const d of dosyaListesi) {
    if (typeof d.yol !== "string") continue;
    const yol = paketDosyaYolu(h.uni, h.ders, d.yol);
    paketYollari.push(yol);
    let r = (devam.has(yol) || d.sha256) ? await c.match(yol) : undefined;
    if (r && d.sha256 && !(await icerikEslesiyor(r, d.sha256))) r = undefined;
    if (!r) {
      r = await getir(yol, s, say);
      if (d.sha256 && globalThis.crypto?.subtle && !(await icerikEslesiyor(r, d.sha256))) {
        throw new Error(`Ünite paketi güncelleniyor, yeniden deneyin: ${d.yol}`);
      }
      await kaydet(yol, r.clone());
    } else if (!meta.dosyalar.includes(yol)) {
      meta.dosyalar.push(yol);
    }
    resimMetni.push(await r.text());
  }

  // 4. Question images: content addressed, so any stored copy (from this or another course) is reused.
  const { astro, img } = sayfaVarliklari(resimMetni.join("\n"));
  for (const yol of img) {
    const var_ = await c.match(yol);
    if (var_) {
      if (!meta.dosyalar.includes(yol)) meta.dosyalar.push(yol);
      continue;
    }
    await kaydet(yol, await getir(yol, s, say));
  }

  // 5. Scripts and styles, with their imports: usually already in the shell cache.
  meta.varliklar = await varliklariTopla(astro, s);
  meta.durum = "tamam";
  meta.tarih = new Date().toISOString();
  meta.boyut = Math.max(h.boyut, alinan);
  if (s.guvenli && !(await s.guvenli())) throw new Error("Çalışma sırasında otomatik güncelleme ertelendi.");
  if (gecici && onceki) {
    // Preserve original responses before touching a ready cache. If the final write fails, restore them.
    const yedekYol = (yol: string) => `/__ao-gecici-eski__/${encodeURIComponent(yol)}`;
    const eskiVar = new Set<string>();
    for (const yol of degisenler) {
      const eski = await c.match(yol);
      if (eski) { await gecici.put(yedekYol(yol), eski); eskiVar.add(yol); }
    }
    if (s.guvenli && !(await s.guvenli())) throw new Error("Çalışma sırasında otomatik güncelleme ertelendi.");
    const yazilan: string[] = [];
    try {
      // If the browser is terminated during publication, the existing partial-state recovery remains honest.
      await metaYaz({ ...meta, durum: "yarim" }, depo);
      for (const yol of degisenler) {
        const yanit = await gecici.match(yol);
        if (!yanit) throw new Error(`Geçici güncelleme dosyası bulunamadı: ${yol}`);
        await c.put(yol, yanit);
        yazilan.push(yol);
      }
      await metaYaz(meta, depo);
    } catch (hata) {
      for (const yol of yazilan) {
        const eski = eskiVar.has(yol) ? await gecici.match(yedekYol(yol)) : undefined;
        if (eski) await c.put(yol, eski);
        else await c.delete(yol);
      }
      await metaYaz(onceki, depo);
      throw hata;
    }
  } else await metaYaz(meta, depo);
  s.ilerleme?.({ alinan: toplam, toplam });
  return meta;
  } finally {
    if (geciciAd) await depo.delete(geciciAd).catch((hata) => console.warn("Geçici paket temizlenemedi", hata));
  }
}

/** Every metadata record in the course cache. */
export async function metalariListele(depo: PaketDeposu = caches): Promise<DersMeta[]> {
  const c = await depo.open(ONBELLEK.ders);
  const sonuc: DersMeta[] = [];
  for (const istek of await c.keys()) {
    if (!new URL(istek.url).pathname.startsWith("/__cevrimdisi__/")) continue;
    const r = await c.match(istek);
    try {
      const m = r ? metaCoz(await r.json()) : null;
      if (m) sonuc.push(m);
    } catch {
      // unreadable record: listed as missing
    }
  }
  return sonuc;
}

/** Deletes a course: its record and every file no other stored course uses (shared images stay). */
export async function dersSil(uni: string, ders: string): Promise<void> {
  const c = await caches.open(ONBELLEK.ders);
  const hepsi = await metalariListele();
  const hedef = hepsi.find((m) => m.uni === uni && m.ders === ders);
  await c.delete(metaYolu(uni, ders));
  if (!hedef) return;
  const kullanilan = new Set(hepsi.filter((m) => m !== hedef).flatMap((m) => m.dosyalar));
  await Promise.all(hedef.dosyalar.filter((d) => !kullanilan.has(d)).map((d) => c.delete(d)));
  // A copy kept from an earlier visit would still open offline: the learner deleted the course, so it goes too.
  const ziyaret = await caches.open(ONBELLEK.sayfa);
  for (const k of await ziyaret.keys()) {
    const d = dersYolu(new URL(k.url).pathname);
    if (d?.uni === uni && d.ders === ders) await ziyaret.delete(k);
  }
  const calismaOnek = `/calisma/${uni}/${ders}/`;
  for (const k of await c.keys()) {
    if (new URL(k.url).pathname.startsWith(calismaOnek)) await c.delete(k);
  }
}
