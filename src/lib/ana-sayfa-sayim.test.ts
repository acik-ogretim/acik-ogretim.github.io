import { describe, expect, it } from "vitest";
import { bugunGoster, katalogSay } from "./ana-sayfa-sayim";
describe("ana sayfa gerçek katalog sayımı", () => {
  it("counts canonical institution-course IDs, program placements and question availability independently", () => {
    const rows = [
      { uni:"ata", bolum:"ortak", id:"inkilap", soruVar:true },
      { uni:"ata", bolum:"grafik", id:"alias", soruVar:false },
      { uni:"ata", bolum:"grafik", id:"inkilap", soruVar:true },
      { uni:"ata", bolum:"isletme", id:"inkilap", soruVar:true },
      { uni:"auzef", bolum:"cocuk", id:"inkilap", soruVar:false },
      { uni:"test-uni", bolum:"fixture", id:"inkilap", soruVar:true },
    ];
    expect(katalogSay(rows, new Map([["ata/alias","inkilap"]]))).toEqual({ dersler:2, sorulu:1, eslesmeler:3 });
  });
  it("empty data is zero, not invented default counts", () =>
    expect(katalogSay([],new Map())).toEqual({ dersler:0,sorulu:0,eslesmeler:0 }));
});
describe("Bugün bağımsız kart koşulları", () => {
  it.each([[false,0,0,false],[true,0,0,true],[false,2,0,true],[false,0,3,true],[false,2,3,true]] as const)
    ("position=%s repeat=%i favorites=%i => %s",(p,r,f,expected)=>expect(bugunGoster(p,r,f)).toBe(expected));
});
