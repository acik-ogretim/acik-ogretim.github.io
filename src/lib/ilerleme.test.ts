import { describe, expect, it } from "vitest";
import { ilerlemeOzeti, olc, kavramYildizOzetleri } from "./ilerleme";

describe("ilerleme", () => {
  it("yalnız kayıttaki sonuçlardan ölçer", () => {
    expect(olc({ a: [true, true], b: [false, true], c: [true, false], d: [], e: "bozuk" })).toEqual({
      cozulen: 3,
      dogru: 2,
      oran: 67,
      ikiKez: 1,
      tekrar: 2,
    });
  });
  it("dersleri toplar ve çözülmemişleri atar", () => {
    const { toplam, dersler } = ilerlemeOzeti([
      { ders: "x", veri: { a: [true] } },
      { ders: "y", veri: { a: [false], b: [true, true] } },
      { ders: "z", veri: {} },
    ]);
    expect(dersler.map((d) => d.ders)).toEqual(["y", "x"]);
    expect(toplam).toEqual({ cozulen: 3, dogru: 2, oran: 67, ikiKez: 1, tekrar: 1 });
  });
});

it("ATA, AUZEF, Anadolu yıldızlarını tam kimlikle okur, eski kaydı silmez veya yanlış odaya yönlendirmez", () => {
  const yildiz = (terim: string) => ({terim, konu:"1.1", zaman:10});
  const kayitlar = new Map([
    ["yildizli-kavramlar-ataturk-aof-ders-a", JSON.stringify([yildiz("a"), yildiz("a")])],
    ["yildizli-kavramlar-auzef-ders-a", JSON.stringify([yildiz("b")])],
    ["yildizli-kavramlar-anadolu-aof-ders-a", JSON.stringify([yildiz("c")])],
    ["yildizli-kavramlar-auzef-eski-ders", JSON.stringify([yildiz("eski")])],
    ["yildizli-kavramlar-bozuk", "[]"],
    ["quiz-progress-ataturk-aof-ders-a", '{"q":[true]}'],
  ]);
  const depo = {length:kayitlar.size,key:(i:number)=>[...kayitlar.keys()][i]??null,getItem:(k:string)=>kayitlar.get(k)??null};
  const once = JSON.stringify([...kayitlar]);
  const ozet = kavramYildizOzetleri(depo, {
    "ataturk-aof-ders-a":"/ataturk-aof/ortak/ders-a/calisma/",
    "auzef-ders-a":"/auzef/ortak/ders-a/calisma/",
    "anadolu-aof-ders-a":"/anadolu-aof/ortak/ders-a/calisma/",
  });
  expect(ozet).toHaveLength(4);
  expect(ozet.find(x=>x.ders==="ataturk-aof-ders-a")).toEqual({ders:"ataturk-aof-ders-a",sayi:1,url:"/ataturk-aof/ortak/ders-a/calisma/?sekme=kavramlar"});
  expect(ozet.find(x=>x.ders==="auzef-ders-a")?.url).toBe("/auzef/ortak/ders-a/calisma/?sekme=kavramlar");
  expect(ozet.find(x=>x.ders==="anadolu-aof-ders-a")?.url).toBe("/anadolu-aof/ortak/ders-a/calisma/?sekme=kavramlar");
  expect(ozet.find(x=>x.ders==="auzef-eski-ders")?.url).toBeNull();
  expect(JSON.stringify([...kayitlar])).toBe(once);
});
