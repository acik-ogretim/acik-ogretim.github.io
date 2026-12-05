import { beforeEach, describe, expect, it } from "vitest";
import {
  ORTAK_BOLUM_ID,
  canonicalDepartments,
  courseDepartments,
  ortakHedefler,
  resetKanonikOnbellek,
} from "./kanonik";

describe("kanonik ve ortak ders yönlendirmesi", () => {
  beforeEach(() => {
    resetKanonikOnbellek();
  });

  it("6+ bölümde geçen ortak dersleri ve takma kimliklerini ortak bölümüne eşler", async () => {
    const ortak = await ortakHedefler();
    // Anadolu AÖF core common courses + English-program alias
    expect(ortak.get("anadolu-aof/turk-dili-i")).toBe("turk-dili-i");
    expect(ortak.get("anadolu-aof/turkish-language-i")).toBe("turk-dili-i");
    expect(ortak.get("anadolu-aof/ataturk-ilkeleri-ve-inkilap-tarihi-i")).toBe("ataturk-ilkeleri-ve-inkilap-tarihi-i");
    expect(ortak.get("anadolu-aof/ingilizce-i")).toBe("ingilizce-i");

    // ATA AÖF core common courses
    expect(ortak.get("ataturk-aof/ataturk-ilkeleri-ve-inkilap-tarihi-i")).toBe("ataturk-ilkeleri-ve-inkilap-tarihi-i");
    expect(ortak.get("ataturk-aof/turk-dili-i")).toBe("turk-dili-i");
    expect(ortak.get("ataturk-aof/yabanci-dil-i")).toBe("yabanci-dil-i");
    expect(ortak.get("ataturk-aof/temel-bilgi-teknolojileri-i")).toBe("temel-bilgi-teknolojileri-i");

    // AUZEF core common courses + auzef-ders-kimligi alias group
    expect(ortak.get("auzef/turk-dili-i")).toBe("turk-dili-i");
    expect(ortak.get("auzef/istatistik")).toBe("istatistik");
    expect(ortak.get("auzef/istatistik-acgol201")).toBe("istatistik");
    expect(ortak.not?.has?.("auzef/yabanci-ogrenciler-icin-turk-dili-i") ?? !ortak.has("auzef/yabanci-ogrenciler-icin-turk-dili-i")).toBe(true);
  });

  it("yalnız 2-3 bölümde okutulan dersleri ortakHedefler içine almaz", async () => {
    const ortak = await ortakHedefler();
    const bolumler = await courseDepartments();
    // ekonomi-sosyolojisi is in 3 departments in anadolu-aof (< 6)
    expect((bolumler.get("anadolu-aof/ekonomi-sosyolojisi") ?? []).length).toBeGreaterThanOrEqual(2);
    expect((bolumler.get("anadolu-aof/ekonomi-sosyolojisi") ?? []).length).toBeLessThan(6);
    expect(ortak.has("anadolu-aof/ekonomi-sosyolojisi")).toBe(false);
  });

  it("canonicalDepartments ortak derslere ortak, diğerlerine ilk zorunlu bölümü verir", async () => {
    const kanonik = await canonicalDepartments();
    expect(kanonik.get("anadolu-aof/turk-dili-i")).toBe(ORTAK_BOLUM_ID);
    expect(kanonik.get("anadolu-aof/turkish-language-i")).toBe(ORTAK_BOLUM_ID);
    expect(kanonik.get("auzef/istatistik-acgol201")).toBe(ORTAK_BOLUM_ID);
    expect(kanonik.get("anadolu-aof/ekonomi-sosyolojisi")).not.toBe(ORTAK_BOLUM_ID);
  });

  it("courseDepartments sentetik ortak bölümünü saymaz ve takma kimlik bölümlerini birleştirir", async () => {
    const bolumler = await courseDepartments();
    const td = bolumler.get("anadolu-aof/turk-dili-i") ?? [];
    expect(td.some((b) => b.id === ORTAK_BOLUM_ID)).toBe(false);
    expect(td.some((b) => b.id === "iktisat-ingilizce")).toBe(true);
    expect(td.length).toBe(66);

    const ist = bolumler.get("auzef/istatistik") ?? [];
    expect(ist.some((b) => b.id === ORTAK_BOLUM_ID)).toBe(false);
    expect(ist.length).toBe(13);
  });
});
