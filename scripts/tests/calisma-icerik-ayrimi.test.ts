import assert from "node:assert/strict";
import { test } from "vitest";
import { dersAnlatimiHtml, konuOzetiHtml, uniteBaskiHtml } from "../../src/lib/calisma-odasi/akis.ts";
import type { CalismaKonu } from "../../src/lib/calisma-odasi/sema.ts";

function konu(extra: Partial<CalismaKonu> = {}): CalismaKonu {
  return { no: "1.1", baslik: "İlk konu", unite: 1, metin: "Kitabın ilk açıklaması.\nİkinci ayrıntılı paragraf.", video: {}, ...extra } as CalismaKonu;
}
test("özet kitap gövdesinin yerini almaz", () => {
  const k = konu({ calisma: { ozet: "Bağımsız kısa özet.", temelNoktalar: ["Temel fikir"], ornekler: ["Bir olay"] } });
  assert.match(dersAnlatimiHtml(k), /İkinci ayrıntılı paragraf/);
  assert.doesNotMatch(dersAnlatimiHtml(k), /Bağımsız kısa özet/);
  assert.match(konuOzetiHtml(k), /Bağımsız kısa özet/);
  assert.match(konuOzetiHtml(k), /Temel fikir/);
  assert.match(konuOzetiHtml(k), /Bir olay/);
  assert.doesNotMatch(konuOzetiHtml(k), /İkinci ayrıntılı paragraf/);
});
test("kopya özet anlatım sayılmaz; eksik özet kitap metninden doldurulmaz", () => {
  const k = konu({ anlatim: "Tek satırlık özet.", calisma: { ozet: "Tek satırlık özet." } });
  assert.match(dersAnlatimiHtml(k), /Kitabın ilk açıklaması/);
  assert.doesNotMatch(dersAnlatimiHtml(k), /Tek satırlık özet/);
  assert.equal(dersAnlatimiHtml(konu({ metin: "", calisma: { ozet: "Yalnız özet." } })), "");
  assert.equal(konuOzetiHtml(konu()), "");
  assert.doesNotMatch(uniteBaskiHtml(1, "", [konu()], [], new Map(), "ozet"), /Kitabın ilk açıklaması/);
  assert.match(uniteBaskiHtml(1, "", [konu()], [], new Map(), "anlatim"), /Kitabın ilk açıklaması/);
});
