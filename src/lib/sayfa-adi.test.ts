import { describe, expect, it } from "vitest";
import { humanizeSlug, normalizePath, pageName } from "./sayfa-adi";

const NAMES: Record<string, string> = {
  "/": "Ana sayfa",
  "/cevrimdisi/": "Çevrimdışı",
  "/istatistik/": "Ziyaret Sayıları",
  "/anadolu-aof/": "Anadolu AÖF",
  "/anadolu-aof/acil-durum-ve-afet-yonetimi/": "Anadolu AÖF · Acil Durum ve Afet Yönetimi",
  "/anadolu-aof/acil-durum-ve-afet-yonetimi/turk-dili-i/": "Türk Dili I · Anadolu AÖF",
};

describe("normalizePath", () => {
  it("makes slash, query, hash and index.html variants one key", () => {
    expect(normalizePath("/cevrimdisi")).toBe("/cevrimdisi/");
    expect(normalizePath("cevrimdisi/")).toBe("/cevrimdisi/");
    expect(normalizePath("/cevrimdisi/index.html?x=1#y")).toBe("/cevrimdisi/");
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath("")).toBe("/");
  });
});

describe("pageName", () => {
  it("names a known page whatever its slash form", () => {
    expect(pageName("/cevrimdisi/", NAMES)).toBe("Çevrimdışı");
    expect(pageName("/anadolu-aof/acil-durum-ve-afet-yonetimi/turk-dili-i", NAMES)).toBe("Türk Dili I · Anadolu AÖF");
    expect(pageName("/", NAMES)).toBe("Ana sayfa");
  });

  it("names the sub-pages of a course after the course", () => {
    expect(pageName("/anadolu-aof/acil-durum-ve-afet-yonetimi/turk-dili-i/materyaller/", NAMES)).toBe("Materyaller · Türk Dili I · Anadolu AÖF");
    expect(pageName("/anadolu-aof/acil-durum-ve-afet-yonetimi/turk-dili-i/calisma", NAMES)).toBe("Çalışma odası · Türk Dili I · Anadolu AÖF");
  });

  it("names the old study-room address by the words of the course", () => {
    expect(pageName("/calisma/kostum-tarihi/", NAMES)).toBe("Çalışma odası · Kostum tarihi");
  });

  it("falls back to the nearest known parent, then to the words of the last segment", () => {
    expect(pageName("/anadolu-aof/acil-durum-ve-afet-yonetimi/yeni-ders/", NAMES)).toBe("Anadolu AÖF · Acil Durum ve Afet Yönetimi · Yeni ders");
    expect(pageName("/bilinmeyen-sayfa/", NAMES)).toBe("Bilinmeyen sayfa");
  });

  it("never returns a bare path", () => {
    for (const p of ["/a/b/c/d/", "/x", "/anadolu-aof/zz/qq/materyaller/", "/calisma/", "//", "/cevrimdisi-x/"]) {
      expect(pageName(p, NAMES).startsWith("/")).toBe(false);
    }
  });
});

describe("humanizeSlug", () => {
  it("turns a slug into words", () => {
    expect(humanizeSlug("turk-dili-i")).toBe("Turk dili i");
    expect(humanizeSlug("")).toBe("Ana sayfa");
  });
});
