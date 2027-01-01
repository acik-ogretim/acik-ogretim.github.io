import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guncellikDenetle, kokSurum, surumleriUnut, uniSurum } from "./istemci";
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
