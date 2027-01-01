import { describe, expect, it } from "vitest";
import { TAKVIMLER, bugun, ics, kalanMetni, siradaki, turBul } from "./takvim";

const sinav = { ad: "Güz final", bas: "2027-01-09", son: "2027-01-10", tur: "sinav" as const };

describe("takvim", () => {
  it("has the four schools, each with exams and official https links", () => {
    expect(TAKVIMLER.map((t) => t.uni).sort()).toEqual(["anadolu-aof", "ankuzef", "ataturk-aof", "auzef"]);
    for (const t of TAKVIMLER) {
      expect(t.etkinlikler.some((e) => e.tur === "sinav")).toBe(true);
      for (const url of [t.kaynak, ...t.baglantilar.map(([, u]) => u)]) expect(url).toMatch(/^https:\/\//);
      for (const e of t.etkinlikler) expect(e.son >= e.bas).toBe(true);
    }
  });
  it("classifies registration apart from exam centre choices", () => {
    expect(turBul("Dersler", "Güz ders kaydı")).toBe("kayit");
    expect(turBul("Kayıt ve ders seçimi", "Güz vize sınav merkezi tercihi")).toBe("diger");
  });
  it("skips past events and counts days in Turkey", () => {
    const gecmis = { ...sinav, ad: "Vize", bas: "2026-11-14", son: "2026-11-15" };
    expect(siradaki([gecmis, sinav], "sinav", "2026-12-28")).toBe(sinav);
    expect(bugun(new Date("2026-12-28T21:30:00Z"))).toBe("2026-12-29");
    expect(kalanMetni(sinav, "2026-12-28")).toBe("12 gün kaldı");
    expect(kalanMetni(sinav, "2027-01-10")).toBe("Bugün");
  });
  it("names the term registration, not an amnesty row, as the next one", () => {
    const aof = TAKVIMLER.find((t) => t.uni === "anadolu-aof")!;
    expect(siradaki(aof.etkinlikler, "kayit", "2026-12-28")?.ad).toBe("Bahar kayıt yenileme (ekle-sil)");
    expect(siradaki(aof.etkinlikler, "sinav", "2026-12-28")?.bas).toBe("2027-01-16");
  });
  it("writes all-day events with an exclusive end", () => {
    const metin = ics([sinav], "AUZEF", new Date("2026-12-28T10:00:00Z"));
    expect(metin).toContain("DTSTART;VALUE=DATE:20270109\r\nDTEND;VALUE=DATE:20270111");
  });
});

import { etkinlikDurumu, onemliEtkinlik } from "./takvim";
it("takvim dönemi başlangıcı ve bitişi dahil doğru gruba ayrılır", () => {
  const e = {bas:"2026-12-30", son:"2027-01-02"};
  expect(etkinlikDurumu(e,"2026-12-29")).toBe("yaklasan");
  expect(etkinlikDurumu(e,"2026-12-30")).toBe("devam");
  expect(etkinlikDurumu(e,"2027-01-02")).toBe("devam");
  expect(etkinlikDurumu(e,"2027-01-03")).toBe("gecmis");
});

it("önemli görünüm devam eden öğrencinin sınav ve dönem işlerini öne çıkarır", () => {
  expect(onemliEtkinlik({ad:"Güz final",tur:"sinav"})).toBe(true);
  expect(onemliEtkinlik({ad:"Güz kayıt yenileme (ekle-sil)",tur:"kayit"})).toBe(true);
  expect(onemliEtkinlik({ad:"Güz dönem sonu sınavı merkez tercihi (son gün)",tur:"diger"})).toBe(true);
  expect(onemliEtkinlik({ad:"Mezuniyet üç ders sınavı",tur:"sinav"})).toBe(false);
  expect(onemliEtkinlik({ad:"İkinci üniversite kaydı",tur:"kayit"})).toBe(false);
  expect(onemliEtkinlik({ad:"Yaz okulu ders seçimi",tur:"kayit"})).toBe(false);
});

import { rozetDisiYil, tarihRozeti } from "./takvim";
it("tarih rozetinin dışında sadece eksik olan yıl gösterilir", () => {
  expect(rozetDisiYil({bas:"2027-01-09", son:"2027-01-10"})).toBe("2027");
  expect(rozetDisiYil({bas:"2027-01-31", son:"2027-02-02"})).toBe("2027");
  const crossYear = {bas:"2026-12-30", son:"2027-01-02"};
  expect(rozetDisiYil(crossYear)).toBe("");
  expect(tarihRozeti(crossYear).gun).toContain("2026");
  expect(tarihRozeti(crossYear).ay).toContain("2027");
});
