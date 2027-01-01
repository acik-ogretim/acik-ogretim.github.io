import { createHash } from "node:crypto";
// Download, resume and delete against an in-memory Cache Storage and a fake network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONBELLEK, PAKET_AG_BASLIGI, metaYolu } from "./anahtar";
import { dersIndir, dersSil, metaOku, metalariListele, type PaketDeposu, type PaketAg } from "./paket";
import type { DersHedefi } from "./sema";

const TABAN = "https://site.test";
const tam = (u: string) => new URL(u, TABAN).href;

class BellekOnbellek {
  kayit = new Map<string, Response>();
  async match(i: RequestInfo | URL) {
    const r = this.kayit.get(tam(typeof i === "string" ? i : i instanceof URL ? i.href : i.url));
    return r?.clone();
  }
  async put(i: RequestInfo | URL, r: Response) {
    this.kayit.set(tam(typeof i === "string" ? i : i instanceof URL ? i.href : i.url), r.clone());
  }
  async delete(i: RequestInfo | URL) {
    return this.kayit.delete(tam(typeof i === "string" ? i : i instanceof URL ? i.href : i.url));
  }
  async keys() {
    return [...this.kayit.keys()].map((u) => new Request(u));
  }
}

const depolar = new Map<string, BellekOnbellek>();
const ag = new Map<string, string>();
let istekler: string[] = [];
let agBasliklari: string[] = [];
let kopacak: string | null = null;

const SAYFA = (ek = "") =>
  `<h1 id="ders-adi">Anatomi</h1><script type="module" src="/_astro/giris.A.js"></script><img src="/_img/ortak.png">${ek}`;

beforeEach(() => {
  depolar.clear();
  istekler = [];
  agBasliklari = [];
  kopacak = null;
  ag.clear();
  ag.set("/auzef/b/anatomi/", SAYFA());
  ag.set("/veri/auzef/anatomi.json", '{"questions":[]}');
  ag.set("/auzef/b/anatomi/materyaller/", "<p>materyal</p>");
  ag.set("/ders/auzef/anatomi/index.json", JSON.stringify({ v: 1, dosyalar: [{ yol: "unite/1.json", boyut: 10 }] }));
  ag.set("/ders/auzef/anatomi/unite/1.json", '{"sorular":[{"text":"<img src=\\"/_img/unite.png\\">"}]}');
  ag.set("/_img/unite.png", "PNG2");
  ag.set("/_img/ortak.png", "PNG");
  ag.set("/_astro/giris.A.js", 'import"./ortak.B.js";');
  ag.set("/_astro/ortak.B.js", "export const x=1;");
  vi.stubGlobal("caches", {
    open: async (ad: string) => {
      let c = depolar.get(ad);
      if (!c) depolar.set(ad, (c = new BellekOnbellek()));
      return c;
    },
    delete: async (ad: string) => depolar.delete(ad),
  });
  vi.stubGlobal("fetch", async (u: string, init?: RequestInit) => {
    const yol = new URL(u, TABAN).pathname;
    istekler.push(yol);
    if (new Headers(init?.headers).get(PAKET_AG_BASLIGI) === "1") agBasliklari.push(yol);
    if (yol === kopacak) throw new TypeError("Failed to fetch");
    const govde = ag.get(yol);
    return govde === undefined ? new Response("yok", { status: 404 }) : new Response(govde, { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const hedef = (ek: Partial<DersHedefi> = {}): DersHedefi => ({
  uni: "auzef",
  ders: "anatomi",
  yol: "/auzef/b/anatomi/",
  hash: "h1",
  boyut: 100,
  kabuk: "k1",
  ...ek,
});

describe("dersIndir", () => {
  it("stores the page, data, materials, images and every script the page imports", async () => {
    const ilerleme: number[] = [];
    const m = await dersIndir(hedef(), { ilerleme: (i) => ilerleme.push(i.alinan) });
    expect(m.durum).toBe("tamam");
    expect(m.ad).toBe("Anatomi");
    expect(m.dosyalar.sort()).toEqual([
      "/_img/ortak.png",
      "/_img/unite.png",
      "/auzef/b/anatomi/",
      "/auzef/b/anatomi/materyaller/",
      "/ders/auzef/anatomi/index.json",
      "/ders/auzef/anatomi/unite/1.json",
      "/veri/auzef/anatomi.json",
    ]);
    expect(m.varliklar.sort()).toEqual(["/_astro/giris.A.js", "/_astro/ortak.B.js"]);
    expect(await depolar.get(ONBELLEK.varlik)?.match("/_astro/ortak.B.js")).toBeTruthy();
    expect(ilerleme.at(-1)).toBe(100);
  });

  it("resumes an interrupted download without fetching stored files again", async () => {
    kopacak = "/_img/ortak.png";
    await expect(dersIndir(hedef())).rejects.toThrow();
    const yarim = await metaOku("auzef", "anatomi");
    expect(yarim?.durum).toBe("yarim");
    expect(yarim?.dosyalar).toContain("/veri/auzef/anatomi.json");
    kopacak = null;
    istekler = [];
    const m = await dersIndir(hedef());
    expect(m.durum).toBe("tamam");
    expect(istekler).not.toContain("/veri/auzef/anatomi.json");
    expect(istekler).toContain("/_img/ortak.png");
  });

  it("an update with a new hash fetches every file again", async () => {
    await dersIndir(hedef());
    ag.set("/auzef/b/anatomi/", SAYFA("<p>yeni</p>"));
    istekler = [];
    const m = await dersIndir(hedef({ hash: "h2" }));
    expect(m.hash).toBe("h2");
    expect(istekler).toContain("/veri/auzef/anatomi.json");
    const sayfa = await depolar.get(ONBELLEK.ders)?.match("/auzef/b/anatomi/");
    expect(await sayfa?.text()).toContain("yeni");
  });

  it("reuses unchanged unit JSON after a course update and fetches changed bytes only", async () => {
    const base = "/ders/auzef/anatomi/";
    const one = base + "unite/1.json", two = base + "unite/2.json";
    const index = () => ag.set(base + "index.json", JSON.stringify({ v: 1, dosyalar: [one,two].map(path => ({
      yol: path.slice(base.length), sha256: createHash("sha256").update(ag.get(path)!).digest("hex"),
    })) }));
    ag.set(two, '{"sorular":[{"text":"old"}]}');
    index();
    await dersIndir(hedef());
    ag.set(two, '{"sorular":[{"text":"new"}]}');
    index();
    istekler = [];
    const m = await dersIndir(hedef({ hash: "h2" }));
    expect(m.durum).toBe("tamam");
    expect(istekler).not.toContain(one);
    expect(istekler).toContain(two);
    expect(await (await depolar.get(ONBELLEK.ders)?.match(two))?.text()).toContain("new");
  });

  it("automatic refresh keeps the ready old package if the new network read fails", async () => {
    await dersIndir(hedef());
    const c = depolar.get(ONBELLEK.ders)!;
    const eski = await (await c.match("/auzef/b/anatomi/"))?.text();
    ag.set("/auzef/b/anatomi/", SAYFA("<p>yeni</p>"));
    kopacak = "/ders/auzef/anatomi/unite/1.json";
    await expect(dersIndir(hedef({ hash: "h2" }), { oncekiKoru: true, guvenli: async () => true })).rejects.toThrow();
    expect(await metaOku("auzef", "anatomi")).toMatchObject({ hash: "h1", durum: "tamam" });
    expect(await (await c.match("/auzef/b/anatomi/"))?.text()).toBe(eski);
    expect([...depolar.keys()].some(k => k.startsWith("ao-gecici-ders-"))).toBe(false);
  });

  it("automatic refresh refuses to publish if the learner starts working before commit", async () => {
    await dersIndir(hedef());
    const c = depolar.get(ONBELLEK.ders)!;
    const eski = await (await c.match("/auzef/b/anatomi/"))?.text();
    ag.set("/auzef/b/anatomi/", SAYFA("<p>yeni</p>"));
    await expect(dersIndir(hedef({ hash: "h2" }), { oncekiKoru: true, guvenli: async () => false })).rejects.toThrow();
    expect(await metaOku("auzef", "anatomi")).toMatchObject({ hash: "h1", durum: "tamam" });
    expect(await (await c.match("/auzef/b/anatomi/"))?.text()).toBe(eski);
  });

  it("automatic refresh rolls back already written files if final cache publication fails", async () => {
    await dersIndir(hedef());
    const c = depolar.get(ONBELLEK.ders)!;
    const eski = await (await c.match("/auzef/b/anatomi/"))?.text();
    ag.set("/auzef/b/anatomi/", SAYFA("<p>yeni</p>"));
    const put = c.put.bind(c);
    let fail = true;
    c.put = async (key, response) => {
      if (key === "/veri/auzef/anatomi.json" && fail) { fail = false; throw new Error("storage write failed"); }
      return put(key, response);
    };
    await expect(dersIndir(hedef({ hash: "h2" }), { oncekiKoru: true, guvenli: async () => true })).rejects.toThrow("storage write failed");
    expect(await metaOku("auzef", "anatomi")).toMatchObject({ hash: "h1", durum: "tamam" });
    expect(await (await c.match("/auzef/b/anatomi/"))?.text()).toBe(eski);
    expect([...depolar.keys()].some(k => k.startsWith("ao-gecici-ders-"))).toBe(false);
  });

  it("automatic refresh stages only changed hashed files and commits a verified package", async () => {
    const base = "/ders/auzef/anatomi/", one = base + "unite/1.json", two = base + "unite/2.json";
    const index = () => ag.set(base + "index.json", JSON.stringify({ v: 1, dosyalar: [one, two].map(path => ({ yol: path.slice(base.length), sha256: createHash("sha256").update(ag.get(path)!).digest("hex") })) }));
    ag.set(two, '{"sorular":[{"text":"old"}]}'); index();
    await dersIndir(hedef());
    ag.set(two, '{"sorular":[{"text":"new"}]}'); index();
    istekler = []; agBasliklari = [];
    const m = await dersIndir(hedef({ hash: "h2" }), { oncekiKoru: true, guvenli: async () => true });
    expect(m).toMatchObject({ hash: "h2", durum: "tamam" });
    expect(istekler).not.toContain(one); expect(istekler).toContain(two);
    expect(agBasliklari).toContain(two);
    expect(await (await depolar.get(ONBELLEK.ders)?.match(two))?.text()).toContain("new");
    expect([...depolar.keys()].some(k => k.startsWith("ao-gecici-ders-"))).toBe(false);
  });

  it("stores the study room page, its manifest and every unit file with the course", async () => {
    ag.set(
      "/auzef/b/anatomi/calisma/",
      '<script is:inline type="application/json" id="co-veri" data-src="/calisma/auzef/anatomi/manifest.json"></script>' +
        '<script type="module" src="/_astro/calisma.C.js"></script>',
    );
    ag.set("/_astro/calisma.C.js", "export const y=1;");
    ag.set(
      "/calisma/auzef/anatomi/manifest.json",
      JSON.stringify({ uniteler: [{ adres: "/calisma/auzef/anatomi/unite-01.json" }, { adres: "/calisma/auzef/anatomi/unite-02.json" }] }),
    );
    ag.set("/calisma/auzef/anatomi/unite-01.json", '{"konular":[]}');
    ag.set("/calisma/auzef/anatomi/unite-02.json", '{"konular":[{"html":"<img src=\\"/_img/konu.png\\">"}]}');
    ag.set("/_img/konu.png", "PNG3");
    const gorsel = `/medya/gorsel/${"c".repeat(64)}.webp`;
    ag.set("/calisma/auzef/anatomi/unite-01.json", JSON.stringify({ konular: [{ html: `<img src="${gorsel}"><img src="${gorsel}">`, ses: "https://example.org/track.mp3" }] }));
    ag.set(gorsel, "WEBP");
    const m = await dersIndir(hedef());
    expect(m.dosyalar.filter(yol => yol === gorsel)).toHaveLength(1);
    expect(await (await depolar.get(ONBELLEK.ders)?.match(gorsel))?.text()).toBe("WEBP");
    expect(istekler.filter(yol => yol === gorsel)).toHaveLength(1);
    expect(istekler.some(yol => yol.includes("track.mp3"))).toBe(false);
    expect(m.durum).toBe("tamam");
    expect(m.dosyalar).toEqual(
      expect.arrayContaining([
        "/auzef/b/anatomi/calisma/",
        "/calisma/auzef/anatomi/manifest.json",
        "/calisma/auzef/anatomi/unite-01.json",
        "/calisma/auzef/anatomi/unite-02.json",
        "/_img/konu.png",
      ]),
    );
    expect(m.varliklar).toContain("/_astro/calisma.C.js");
    // a broken unit file leaves the download unfinished, so the next tap resumes it
    kopacak = "/calisma/auzef/anatomi/unite-02.json";
    await expect(dersIndir(hedef({ hash: "h2" }))).rejects.toThrow();
    expect((await metaOku("auzef", "anatomi"))?.durum).toBe("yarim");
  });

  it("checks room unit hashes, fetching only changed content on update", async () => {
    const base = "/calisma/auzef/anatomi/";
    const one = base + "unite-01.json", two = base + "unite-02.json";
    ag.set("/auzef/b/anatomi/calisma/", '<script id="co-veri" data-src="'+base+'manifest.json"></script>');
    ag.set(one, '{"konular":[1]}');
    ag.set(two, '{"konular":[2]}');
    const index = () => ag.set(base + "manifest.json", JSON.stringify({ uniteler: [one,two].map(adres => ({
      adres, sha256: createHash("sha256").update(ag.get(adres)!).digest("hex"),
    })) }));
    index();
    await dersIndir(hedef());
    ag.set(two, '{"konular":[3]}');
    index();
    istekler = [];
    expect((await dersIndir(hedef({ hash: "h2" }))).durum).toBe("tamam");
    expect(istekler).not.toContain(one);
    expect(istekler).toContain(two);
  });

  it("downloads only the course's own marked interactive HTML", async () => {
    const own = "/calisma/auzef/anatomi/teslim-provasi.html";
    const other = "/calisma/auzef/fizyoloji/teslim-provasi.html";
    const traversal = "/calisma/auzef/anatomi/../teslim-provasi.html";
    ag.set("/auzef/b/anatomi/calisma/", [
      `<a data-calisma-ek="${own}">Own</a>`,
      `<a data-calisma-ek="${other}">Other course</a>`,
      `<a data-calisma-ek="${traversal}">Traversal</a>`,
      '<a data-calisma-ek="https://example.test/teslim-provasi.html">External</a>',
    ].join(""));
    ag.set(own, "<!doctype html><title>Practice</title>");
    const m = await dersIndir(hedef());
    expect(m.durum).toBe("tamam");
    expect(m.dosyalar).toContain(own);
    expect(m.dosyalar).not.toContain(other);
    expect(m.dosyalar).not.toContain(traversal);
    expect(m.dosyalar).not.toContain("https://example.test/teslim-provasi.html");
    await dersSil("auzef", "anatomi");
    expect(await depolar.get(ONBELLEK.ders)?.match(own)).toBeUndefined();
  });

  it("a course without a materials page is still complete", async () => {
    ag.delete("/auzef/b/anatomi/materyaller/");
    const m = await dersIndir(hedef());
    expect(m.durum).toBe("tamam");
    expect(m.dosyalar).not.toContain("/auzef/b/anatomi/materyaller/");
  });
});

describe("native-compatible injected package ports", () => {
  function port() {
    const dosyalar = new Map<string, BellekOnbellek>();
    const depo: PaketDeposu = {
      open: async ad => {
        let bag = dosyalar.get(ad);
        if (!bag) dosyalar.set(ad, bag = new BellekOnbellek());
        return bag;
      },
      delete: async ad => dosyalar.delete(ad),
    };
    const yollar: string[] = [];
    const network: PaketAg = async (u, init) => {
      const yol = new URL(u, TABAN).pathname;
      yollar.push(yol);
      if (yol.startsWith("/ders/")) expect(new Headers(init?.headers).get(PAKET_AG_BASLIGI)).toBe("1");
      const govde = ag.get(yol);
      return govde === undefined ? new Response("yok", {status:404}) : new Response(govde);
    };
    // Native has no browser CacheStorage; neither global dependency may be consulted.
    vi.stubGlobal("caches", undefined);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Global fetch must not be used"); }));
    return { depo, dosyalar, yollar, ag: network };
  }
  it("uses one injected algorithm for course metadata, assets, hash-based update and course listing", async () => {
    const p = port();
    const base = "/ders/auzef/anatomi/", one=base+"unite/1.json", two=base+"unite/2.json";
    ag.set(two,'{"sorular":[{"id":2}]}');
    const index = () => ag.set(base+"index.json",JSON.stringify({ v:1, dosyalar:[one,two].map(path=>({yol:path.slice(base.length),sha256:createHash("sha256").update(ag.get(path)!).digest("hex")})) }));
    index();
    const s={depo:p.depo,ag:p.ag};
    const m=await dersIndir(hedef(),s);
    expect(m.durum).toBe("tamam");
    expect((await metalariListele(p.depo)).map(c=>c.ders)).toEqual(["anatomi"]);
    expect(await p.dosyalar.get(ONBELLEK.varlik)?.match("/_astro/ortak.B.js")).toBeTruthy();
    expect(await p.dosyalar.get(ONBELLEK.ders)?.match("/_img/unite.png")).toBeTruthy();
    p.yollar.length=0;
    ag.set(two,'{"sorular":[{"id":3}]}');index();
    const yeni=await dersIndir(hedef({hash:"h2"}),{...s,oncekiKoru:true,guvenli:async()=>true});
    expect(yeni).toMatchObject({hash:"h2",durum:"tamam"});
    expect(p.yollar).not.toContain(one);expect(p.yollar).toContain(two);
    expect(await (await p.dosyalar.get(ONBELLEK.ders)?.match(two))?.text()).toContain('"id":3');
    expect(await metaOku("auzef","anatomi",p.depo)).toMatchObject({hash:"h2",durum:"tamam"});
    expect([...p.dosyalar.keys()].some(x=>x.startsWith("ao-gecici-ders-"))).toBe(false);
    expect(depolar.size).toBe(0);expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects wrong bytes and rolls back native storage failure without touching prior ready package", async () => {
    const p=port(),s={depo:p.depo,ag:p.ag};
    const base="/ders/auzef/anatomi/", one=base+"unite/1.json";
    const eski=ag.get(one)!;
    const index=(body:string)=>ag.set(base+"index.json",JSON.stringify({v:1,dosyalar:[{yol:"unite/1.json",sha256:createHash("sha256").update(body).digest("hex")}]}));
    index(eski); await dersIndir(hedef(),s);
    const c=p.dosyalar.get(ONBELLEK.ders)!;
    index("expected-new"); ag.set(one,"wrong-new");
    await expect(dersIndir(hedef({hash:"h2"}),{...s,oncekiKoru:true,guvenli:async()=>true})).rejects.toThrow();
    expect(await metaOku("auzef","anatomi",p.depo)).toMatchObject({hash:"h1",durum:"tamam"});
    expect(await (await c.match(one))?.text()).toBe(eski);
    ag.set(one,"expected-new");
    let fail=true;const put=c.put.bind(c);
    c.put=async (path,response)=>{if(path===one&&fail){fail=false;throw Error("native write failed");}await put(path,response);};
    await expect(dersIndir(hedef({hash:"h2"}),{...s,oncekiKoru:true,guvenli:async()=>true})).rejects.toThrow("native write failed");
    expect(await metaOku("auzef","anatomi",p.depo)).toMatchObject({hash:"h1",durum:"tamam"});
    expect(await (await c.match(one))?.text()).toBe(eski);
    expect([...p.dosyalar.keys()].some(x=>x.startsWith("ao-gecici-ders-"))).toBe(false);
  });
});

describe("dersSil", () => {
  it("removes the course but keeps images another stored course uses", async () => {
    await dersIndir(hedef());
    ag.set("/auzef/b/fizyoloji/", SAYFA().replace("Anatomi", "Fizyoloji"));
    ag.set("/veri/auzef/fizyoloji.json", "{}");
    ag.set("/ders/auzef/fizyoloji/index.json", '{"dosyalar":[]}');
    await dersIndir(hedef({ ders: "fizyoloji", yol: "/auzef/b/fizyoloji/" }));
    await dersSil("auzef", "anatomi");
    const c = depolar.get(ONBELLEK.ders);
    expect(await c?.match(metaYolu("auzef", "anatomi"))).toBeUndefined();
    expect(await c?.match("/auzef/b/anatomi/")).toBeUndefined();
    expect(await c?.match("/_img/ortak.png")).toBeTruthy();
    expect((await metalariListele()).map((m) => m.ders)).toEqual(["fizyoloji"]);
  });
});
