import { describe, expect, it } from "vitest";
import { llmsMetni, llmsTamMetni } from "./llms";
import { pageDataText, pageDataPath, programData, siteData, universityData } from "./page-data";
import { robotsMetni } from "./robots";
import { courseSchema, departmentSchema, universitySchema } from "./schemas";
import type { KatalogUniversitesi } from "./site-haritasi";

const bolum = departmentSchema.parse({ id: "ortak", name: "Ortak" });
const uni = universitySchema.parse({ id: "anadolu-aof", name: "Anadolu Üniversitesi", shortName: "AÖF", faculty: "Açıköğretim", website: "https://example.invalid", departments: [bolum] });
const ders = courseSchema.parse({ id: "gorsel-kultur", name: "Görsel Kültür", code: "KÜL202U" });
const diger = courseSchema.parse({ id: "paketsiz", name: "Paket Yok" });
const yol = "/anadolu-aof/ortak/gorsel-kultur/";
const k: KatalogUniversitesi = { uni, yol: "/anadolu-aof/", bolumler: [{ bolum, yol: "/anadolu-aof/ortak/", dersSayisi: 2 }], dersler: [{ uni, bolum, ders, yol }, { uni, bolum, ders: diger, yol: "/anadolu-aof/ortak/paketsiz/" }] };

describe("ajan veri dizini", () => {
  it("yalnız gerçek paket için JSON bağlar ve ortak bölümün derecesini uydurmaz", () => {
    const m = llmsTamMetni("https://acik-ogretim.github.io", [k], new Set(["anadolu-aof/gorsel-kultur"]));
    expect(m).toContain("### Ortak dersler");
    expect(m).not.toContain("### Ortak (");
    expect(m).toContain("[JSON](https://acik-ogretim.github.io/ders/anadolu-aof/gorsel-kultur/index.json)");
    expect(m).not.toContain("/ders/anadolu-aof/paketsiz/index.json");
    expect(m).toContain("[özet](https://acik-ogretim.github.io/anadolu-aof/ortak/paketsiz/ozet.md)");
  });
  it("hiyerarşiyi gerçek programdan kanonik ortak derse bağlar, eksik paket uydurmaz", () => {
    const alias = courseSchema.parse({ id: "alias", name: "Görsel Kültür", semester: 1 });
    const data = programData(uni, bolum, [alias, ders, diger],
      new Map([["anadolu-aof/alias", ders.id]]), new Map(), new Set(["anadolu-aof/gorsel-kultur"]));
    expect(data.children).toHaveLength(2);
    expect(data.children[0]).toMatchObject({ url: yol, data: "/ders/anadolu-aof/gorsel-kultur/index.json", text: `${yol}llms.txt` });
    expect(data.children[1]).not.toHaveProperty("data");
    expect(data.children[1]).not.toHaveProperty("text");
    const md = pageDataText(data, pageDataPath(uni.id, bolum.id), "/anadolu-aof/llms.txt");
    expect(md).toContain("[Görsel Kültür](/anadolu-aof/ortak/gorsel-kultur/llms.txt)");
    expect(md).toContain("[JSON](/ders/anadolu-aof/gorsel-kultur/index.json)");
    expect(siteData([uni]).children[0].data).toBe("/ajan/anadolu-aof/index.json");
    expect(universityData(uni).children[0].data).toBe("/ajan/anadolu-aof/ortak/index.json");
  });
  it("mevcut katalog ve çalışma odasını anlatır, soru veri alanı için robots sınırını korur", () => {
    const m = llmsMetni("https://acik-ogretim.github.io", [k], []);
    expect(m).toContain("/ders/<üniversite>/<ders>/index.json");
    expect(m).toContain("https://acik-ogretim.github.io/veri/dersler.json");
    expect(m).toContain("https://acik-ogretim.github.io/calisma/");
    const r = robotsMetni("https://acik-ogretim.github.io");
    expect(r).toContain("Disallow: /veri/");
    expect(r).toContain("Allow: /veri/dersler.json$");
  });
});
