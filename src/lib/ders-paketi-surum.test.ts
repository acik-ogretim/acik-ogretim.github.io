import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { paketDizini, paketUnitesi, type DersBaglami } from "./ders-baglami";
import { DersDiziniSemasi } from "./ders-paketi/sema";

describe("ders çevrimdışı paket sürümü", () => {
  const course = { id: "sosyolojiye-giris", name: "Sosyolojiye Giriş", code: "SOS", semester: 1 };
  const baglam = {
    questions: [{ id: "q1", text: "Bir soru", options: ["Bir", "İki"], correctAnswer: "A",
      unitNumber: 1, section: "1.1", source: "cikmis-soru", examType: "vize" }],
    units: [1], uniteAdi: new Map([[1, { baslik: "Giriş", alt: [] }]]),
    konuAdi: new Map(), kitap: [], icerik: undefined,
  } as unknown as DersBaglami;
  const paket = (b = baglam) => paketDizini("ataturk-aof", course, b);
  it("identical content gives byte-identical index; legacy date is optional", () => {
    const p = paket();
    expect(JSON.stringify(paket())).toBe(JSON.stringify(p));
    expect(p.surum).toMatch(/^[a-f0-9]{64}$/);
    expect(DersDiziniSemasi.parse(p)).not.toHaveProperty("uretim");
    expect(p.dosyalar[0].sha256).toBe(createHash("sha256").update(JSON.stringify(paketUnitesi(baglam,1))).digest("hex"));
  });
  it("a metadata change invalidates the revision but not unchanged unit file", () => {
    const p = paket();
    const next = paket({ ...baglam, uniteAdi: new Map([[1, { baslik: "Yeni başlık", alt: [] }]]) });
    expect(next.surum).not.toBe(p.surum);
    expect(next.dosyalar).toEqual(p.dosyalar);
  });
  it("same byte count but different question content invalidates unit and directory", () => {
    const p = paket();
    const next = paket({ ...baglam, questions: [{ ...baglam.questions[0], text: "Bir soru".replace("Bir","Her") }] });
    expect(next.surum).not.toBe(p.surum);
    expect(next.dosyalar[0].boyut).toBe(p.dosyalar[0].boyut);
    expect(next.dosyalar[0].sha256).not.toBe(p.dosyalar[0].sha256);
  });
  it("lists the exact on-demand transcript bytes in the existing offline directory", () => {
    const metin = JSON.stringify([{ sec:0, title:"Örnek" }]);
    const p = paketDizini("ataturk-aof", course, baglam, [{ yol:"medya/youtube-ABCDEFGHIJK.json", metin }]);
    expect(p.dosyalar.at(-1)).toEqual({
      yol:"medya/youtube-ABCDEFGHIJK.json", boyut:Buffer.byteLength(metin),
      sha256:createHash("sha256").update(metin).digest("hex"),
    });
    expect(p.surum).not.toBe(paket().surum);
  });
});
