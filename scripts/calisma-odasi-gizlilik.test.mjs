import { test } from "node:test";
import assert from "node:assert/strict";
import { guvenliOdaCiktisi } from "./calisma-odasi-paketle.mjs";

test("Duyu public output hides source, filters overlap, preserves authorship and captions", () => {
  const excerpt = Array.from({length: 26}, (_, i) => "kelime" + i).join(" ");
  const original = "### Konuyu anla\n\nKendi örneğinle karşılaştır.";
  const media = [{ kaynak: "VlBHV7ZtFfY", satirlar: [{ bas: 1, bit: 2, m: "Özgün döküm.", konu: null }] }];
  const oda = {
    uni: "auzef", ders: "okul-oncesi-donemde-duyu-egitimi", medyalar: media,
    kavramlar: [
      { terim: "Kitap", tanim: "Özel kitap cümlesi", kaynak: "kitap" },
      { terim: "Örnek", tanim: "Editör açıklaması", kaynak: "etkinlik" },
    ],
    konular: [{ no: "5.1", sayfa: 4, metin: excerpt, html: "<p>Özel</p>",
      anlatim: original + "\n\n" + excerpt,
      calisma: { ozet: "Özgün özet.", miniTest: [{ soru: "Örnek?", cevap: "A", dayanak: excerpt }] } }],
  };
  const out = guvenliOdaCiktisi(oda);
  assert.equal(out.konular[0].anlatim, original);
  assert.equal(out.konular[0].sayfa, 4);
  assert.ok(!("metin" in out.konular[0]) && !("html" in out.konular[0]));
  assert.ok(!("dayanak" in out.konular[0].calisma.miniTest[0]));
  assert.equal(out.kavramlar.length, 1);
  assert.deepEqual(out.medyalar, media);
  assert.equal(oda.konular[0].metin, excerpt);
  const other = { ...oda, ders: "other" };
  assert.equal(guvenliOdaCiktisi(other), other);
  const turkce = { ...oda, ders: "cocuklukta-yabanci-dil-olarak-turkce-ogretimi" };
  assert.deepEqual(guvenliOdaCiktisi(turkce), { ...out, ders: turkce.ders });
});
