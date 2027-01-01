import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alan, destekVar, dersMetaOku, guncellikDenetle, indir, indiriliyorMu, kokSurum, listele, silmeDestegi, surumleriUnut, uniSurum } from "./istemci";
import { metalariListele } from "./paket";
import type { DersMeta } from "./sema";

vi.mock("./paket", async (importOriginal) => ({ ...(await importOriginal<typeof import("./paket")>()), metalariListele: vi.fn() }));
const root = { kabuk: "k1", olusturma: "2027-01-01", uniler: { auzef: { ad: "AUZEF", h: "u1" } } };
const uni = { uni: "auzef", dersler: { anatomi: ["/auzef/b/anatomi/", "h2", 100] } };
const stored = (extra: Partial<DersMeta> = {}): DersMeta => ({ v: 1, uni: "auzef", ders: "anatomi", ad: "Anatomi", yol: "/auzef/b/anatomi/", hash: "h1", kabuk: "k1", boyut: 100, tarih: "2027-01-01", durum: "tamam", dosyalar: [], varliklar: [], ...extra });
beforeEach(() => { surumleriUnut(); vi.stubGlobal("navigator", { onLine: true, serviceWorker: {} }); vi.stubGlobal("caches", {}); });
afterEach(() => { surumleriUnut(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("offline version checks", () => {
  it("retries offline and failed manifests when the foreground reconnects", async () => {
    const nav = { onLine: false, serviceWorker: {} }; vi.stubGlobal("navigator", nav);
    const fetcher = vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("auzef.json") ? uni : root)));
    vi.stubGlobal("fetch", fetcher);
    expect(await kokSurum()).toBeNull(); expect(await uniSurum("auzef")).toBeNull(); expect(fetcher).not.toHaveBeenCalled();
    nav.onLine = true;
    expect(await kokSurum()).toEqual(root); expect(await uniSurum("auzef")).toEqual(uni); expect(fetcher).toHaveBeenCalledTimes(2);
    expect(await kokSurum()).toEqual(root); expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("does not confuse network failure or partial downloads with all courses being current", async () => {
    vi.mocked(metalariListele).mockResolvedValue([stored(), stored({ ders: "yarim", durum: "yarim" })]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    const sonuc = await guncellikDenetle();
    expect(sonuc).toEqual({ guncellemeler: new Set(), dogrulanamayan: 1, eksik: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(uni))));
    expect((await guncellikDenetle()).guncellemeler).toEqual(new Set(["auzef/anatomi"]));
  });
});

describe("native offline v1 integration", () => {
  const hedef = { uni: "auzef", ders: "anatomi", yol: "/auzef/b/anatomi/", hash: "h2", boyut: 100, kabuk: "k1", ad: "Anatomi", uniAd: "AUZEF" };
  const tamam = stored({ hash: "h2", dosyalar: [hedef.yol] });
  const yerel = (offline: unknown, isNative = () => true) => {
    vi.stubGlobal("window", { AONative: { isNative, offline }, dispatchEvent: vi.fn() });
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init?: unknown) {} });
  };
  const bridge = () => ({ version: 1, list: vi.fn(async () => [tamam]), download: vi.fn(async (_h: unknown): Promise<DersMeta | null> => tamam), storage: vi.fn(async () => ({ kullanilan: 100, kota: 1000, kalici: true })) });
  const manifestFetch = () => vi.stubGlobal("fetch", vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("auzef.json") ? uni : root))));
  it("only recognizes a complete v1 bridge on native; web remains unchanged", () => {
    vi.stubGlobal("navigator", {onLine: true}); vi.stubGlobal("caches", undefined);
    yerel(bridge()); expect(destekVar()).toBe(true); expect(silmeDestegi()).toBe(false);
    for (const p of [null, {version:2,list:()=>[]}, {version:1,list:()=>[]}]) {
      yerel(p); expect(destekVar()).toBe(false);
    }
    vi.stubGlobal("navigator", {onLine: true, serviceWorker:{}}); vi.stubGlobal("caches",{});
    yerel(undefined); expect(destekVar()).toBe(false);
    yerel(bridge(),()=>false); expect(destekVar()).toBe(true); expect(silmeDestegi()).toBe(true);
  });
  it("uses exact manifest target, metadata and disk usage without SW or CacheStorage", async () => {
    vi.stubGlobal("navigator", {onLine: true}); vi.stubGlobal("caches", undefined); manifestFetch();
    const b=bridge(); yerel(b);
    expect(await listele()).toEqual([tamam]); expect(await dersMetaOku("auzef","anatomi")).toEqual(tamam);
    expect(await dersMetaOku("auzef","other")).toBeNull();
    expect(await alan()).toEqual({kullanilan:100,kota:1000,kalici:true});
    const p=indir("auzef","anatomi","Anatomi");
    expect(indiriliyorMu("auzef","anatomi")).toBe(true);
    expect(indir("auzef","anatomi","Anatomi")).toBe(p);
    expect(await p).toEqual(tamam); expect(b.download).toHaveBeenCalledExactlyOnceWith(hedef);
    expect(indiriliyorMu("auzef","anatomi")).toBe(false); expect(metalariListele).not.toHaveBeenCalled();
  });
  it("rejects wrong course/version, invalid lists/storage, and does not report partial ready", async () => {
    vi.stubGlobal("navigator", {onLine:true}); vi.stubGlobal("caches",undefined); manifestFetch();
    const b=bridge(); yerel(b);
    b.download.mockResolvedValueOnce(stored({hash:"wrong",dosyalar:[hedef.yol]}));
    await expect(indir("auzef","anatomi")).rejects.toThrow("uyuşmuyor");
    b.download.mockResolvedValueOnce(stored({hash:"h2",dosyalar:[]}));
    await expect(indir("auzef","anatomi")).rejects.toThrow("indirme kaydı doğrulanamadı");
    const partial=stored({hash:"h2",durum:"yarim"});
    b.download.mockResolvedValueOnce(partial);
    expect((await indir("auzef","anatomi"))?.durum).toBe("yarim");
    b.download.mockResolvedValueOnce(null);
    expect(await indir("auzef","anatomi")).toBeNull();
    b.list.mockResolvedValueOnce([tamam,tamam]);
    await expect(listele()).rejects.toThrow("mükerrer");
    b.storage.mockResolvedValueOnce({kullanilan:-1,kota:1000,kalici:true});
    await expect(alan()).rejects.toThrow("depolama bilgisi doğrulanamadı");
  });
});
