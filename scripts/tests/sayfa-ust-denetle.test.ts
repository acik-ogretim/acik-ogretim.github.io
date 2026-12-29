import { describe, expect, it } from "vitest";
import { fallbackDescription, findProblems, isGeneratedRedirect, readHead } from "../sayfa-ust-denetle.mjs";

const FALLBACK = "Anadolu AÖF, Atatürk AÖF, İstanbul AUZEF ve Ankara ANKUZEF öğrencileri için ücretsiz çalışma portalı: çıkmış sorular.";

const page = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`;
const GOOD = page(
  `<title>Çevrimdışı | Açık Öğretim Portal</title>
   <meta name="description" content="İndirdiğin dersler, kullanılan alan ve güncellemeler.">
   <meta property="og:title" content="Çevrimdışı | Açık Öğretim Portal">
   <meta property="og:description" content="İndirdiğin dersler, kullanılan alan ve güncellemeler.">`,
);

describe("readHead", () => {
  it("reads title, description and og tags", () => {
    const h = readHead(GOOD);
    expect(h.title).toBe("Çevrimdışı | Açık Öğretim Portal");
    expect(h.description).toContain("İndirdiğin dersler");
    expect(h.ogTitle).toBe(h.title);
    expect(h.ogDescription).toBe(h.description);
  });

  it("reads quoted markup and decodes one layer in each context", () => {
    const head = readHead(page(`<title>&amp;lt; &#x1F600;</title>
      <meta content="a > b &amp;quot; &copy=1" name=description>
      <meta property=og:title content='a &quot;b&quot;'>`));
    expect(head.title).toBe("&lt; 😀");
    expect(head.description).toBe("a > b &quot; &copy=1");
    expect(head.ogTitle).toBe('a "b"');
  });
  it("decodes entities and treats a missing tag as null", () => {
    const h = readHead(page(`<title>Tom &amp; Jerry</title>`));
    expect(h.title).toBe("Tom & Jerry");
    expect(h.description).toBeNull();
    expect(h.ogTitle).toBeNull();
  });
});

describe("findProblems", () => {
  it("accepts a page with its own title, description and og tags", () => {
    expect(findProblems("/cevrimdisi/", readHead(GOOD), FALLBACK)).toEqual([]);
  });

  it("reports a page without title, description or og tags", () => {
    const problems = findProblems("/pip-oynatici/", readHead(page(`<title></title>`)), FALLBACK);
    expect(problems.join(" | ")).toMatch(/başlık/);
    expect(problems.join(" | ")).toMatch(/meta description/);
    expect(problems.join(" | ")).toMatch(/og:title/);
    expect(problems.join(" | ")).toMatch(/og:description/);
  });

  it("reports the site-wide description on any page except the home page", () => {
    const head = readHead(
      page(`<title>Yedek | Açık Öğretim Portal</title><meta name="description" content="${FALLBACK}"><meta property="og:title" content="Y"><meta property="og:description" content="${FALLBACK}">`),
    );
    expect(findProblems("/yedek/", head, FALLBACK).join(" ")).toMatch(/site geneli/);
    expect(findProblems("/", head, FALLBACK)).toEqual([]);
  });

  it("reports a description that is too short", () => {
    const head = readHead(page(`<title>X | Açık Öğretim Portal</title><meta name="description" content="kısa"><meta property="og:title" content="X"><meta property="og:description" content="kısa">`));
    expect(findProblems("/x/", head, FALLBACK).join(" ")).toMatch(/çok kısa/);
  });
});

describe("isGeneratedRedirect", () => {
  it("recognises the stub Astro writes for Astro.redirect() and nothing else", () => {
    expect(isGeneratedRedirect(readHead(page(`<title>Redirecting to: /anadolu-aof/x/y</title>`)))).toBe(true);
    expect(isGeneratedRedirect(readHead(page(`<title>Çalışma odası taşındı: Kostüm Tarihi</title>`)))).toBe(false);
  });
});

describe("fallbackDescription", () => {
  it("reads the site-wide description from src/lib/seo.ts", () => {
    expect(fallbackDescription()).toContain("ücretsiz çalışma portalı");
  });
});
