import { describe, expect, it } from "vitest";
import { universiteYildizDegistir, favorilerOnce, universiteYildizlari, UNIVERSITE_YILDIZ_ANAHTARI } from "./universite-yildiz";
import { tarihRozeti } from "./takvim";
import { birlestir } from "./yedek";

describe("üniversite tercihleri", () => {
  it("birden fazla seçimi ve kararlı sıralamayı korur, diğer okulları gizlemez", () => {
    const liste = universiteYildizDegistir(universiteYildizDegistir([], "c", true), "b", true);
    expect(favorilerOnce(["a", "b", "c", "d"], x => x, liste)).toEqual(["b", "c", "a", "d"]);
    expect(universiteYildizDegistir(liste, "c", false)).toEqual(["b"]);
    expect(birlestir(UNIVERSITE_YILDIZ_ANAHTARI, '["a"]', '["b"]')).toBe('["a","b"]');
  });
  it("geçersiz kayıtları atlar ve mükerrer tercihi temizler", () => {
    expect(universiteYildizlari({getItem: () => '["a","a",null,3]'} as unknown as Storage)).toEqual(["a"]);
    expect(universiteYildizlari({getItem: () => '{'} as unknown as Storage)).toEqual([]);
  });
  it("tek gün, ay içi ve aylar arası aralığı doğru gösterir", () => {
    expect(tarihRozeti({bas:"2026-12-16",son:"2026-12-16"}).gun).toBe("16");
    expect(tarihRozeti({bas:"2026-12-16",son:"2026-12-17"}).gun).toBe("16–17");
    const r = tarihRozeti({bas:"2026-12-30",son:"2027-01-03"});
    expect(r.gun).toContain("2026"); expect(r.ay).toContain("2027");
  });
});
