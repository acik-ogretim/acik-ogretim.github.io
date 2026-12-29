import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOLUM_YILDIZ_ANAHTARI, bolumYildizDegistir, bolumYildizlari, bolumYildizlariniAc, bolumYildizliMi } from "./bolum-yildiz";

describe("bolum-yildiz", () => {
  const depo = new Map<string, string>();
  beforeEach(() => {
    depo.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => depo.get(k) ?? null,
      setItem: (k: string, v: string) => void depo.set(k, v),
    });
  });

  it("stars one university's department only", () => {
    bolumYildizDegistir("auzef", "cocuk-gelisimi");
    const liste = bolumYildizlari();
    expect(liste).toEqual(["auzef/cocuk-gelisimi"]);
    expect(bolumYildizliMi(liste, "auzef", "cocuk-gelisimi")).toBe(true);
    expect(bolumYildizliMi(liste, "anadolu-aof", "cocuk-gelisimi")).toBe(false);
    bolumYildizDegistir("auzef", "cocuk-gelisimi");
    expect(bolumYildizlari()).toEqual([]);
  });

  it("an old bare id counts everywhere and is dropped when unstarred", () => {
    depo.set(BOLUM_YILDIZ_ANAHTARI, JSON.stringify(["cocuk-gelisimi"]));
    expect(bolumYildizliMi(bolumYildizlari(), "ataturk-aof", "cocuk-gelisimi")).toBe(true);
    bolumYildizDegistir("ataturk-aof", "cocuk-gelisimi");
    expect(bolumYildizlari()).toEqual([]);
  });

  it("opens old bare ids into one entry per university", () => {
    depo.set(BOLUM_YILDIZ_ANAHTARI, JSON.stringify(["cocuk-gelisimi", "auzef/sosyoloji", "yok"]));
    const harita = { "cocuk-gelisimi": [{ uni: "anadolu-aof" }, { uni: "auzef" }] };
    expect(bolumYildizlariniAc(harita)).toEqual(["anadolu-aof/cocuk-gelisimi", "auzef/cocuk-gelisimi", "auzef/sosyoloji"]);
    expect(JSON.parse(depo.get(BOLUM_YILDIZ_ANAHTARI)!)).toEqual(["anadolu-aof/cocuk-gelisimi", "auzef/cocuk-gelisimi", "auzef/sosyoloji"]);
  });
});
