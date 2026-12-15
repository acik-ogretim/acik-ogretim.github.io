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

test("kaynak Markdown'ı okunur bağlantıya dönüşür", () => {
  const link = "[BM taraf sicili](https://treaties.un.org/pages/viewdetails.aspx?chapter=4&mtdsg_no=iv-11&src=treaty)";
  const a = konu({ metin: "Ayrıntılar ve "+link, calisma: { ozet: "**Kaynak:** "+link, temelNoktalar: [link] } });
  for (const out of [dersAnlatimiHtml(a), konuOzetiHtml(a)]) {
    assert.match(out, /href="https:\/\/treaties\.un\.org\/pages\/viewdetails\.aspx\?chapter=4&amp;mtdsg_no=iv-11&amp;src=treaty"/);
    assert.match(out, /rel="noopener noreferrer">BM taraf sicili<\/a>/);
    assert.doesNotMatch(out, /\[BM taraf sicili\]/);
  }
  assert.match(konuOzetiHtml(a), /<strong>Kaynak:<\/strong>/);
});
test("ders Markdown'ındaki web dışı adres ve ham HTML çalıştırılmaz", () => {
  const out = konuOzetiHtml(konu({ calisma: { ozet: "[dosya](file:///tmp/test) [veri](data:text/plain,metin) <iframe>metin</iframe>" } }));
  assert.doesNotMatch(out, /<a\b|<iframe\b/);
  assert.match(out, /dosya veri &lt;iframe&gt;/);
});

test("Uygulamalar I paketi öğretim biçimini korur ve başlık görselini tekrar etmez", async () => {
  const { readFileSync } = await import("node:fs");
  const folder = new URL("../../public/calisma/auzef/cocuk-gelisimi-uygulamalari-i/", import.meta.url);
  const first = JSON.parse(readFileSync(new URL("unite-01.json", folder), "utf8")).konular[0] as CalismaKonu;
  assert.match(dersAnlatimiHtml(first), /<h4 class="co-ak-h">Çocuk Kavramı<\/h4>/u);
  assert.match(dersAnlatimiHtml(first), /<strong>James ve Prout<\/strong>/u);
  assert.match(dersAnlatimiHtml(first), /rel="noopener noreferrer">BM taraf sicili<\/a>/u);
  for (let n = 1; n <= 10; n++) {
    const f = "unite-" + String(n).padStart(2, "0") + ".json";
    const { konular } = JSON.parse(readFileSync(new URL(f, folder), "utf8")) as { konular: CalismaKonu[] };
    assert.ok(konular.every((k) => k.anlatim?.trim()));
    for (const k of konular) if (k.gorsel) {
      assert.notEqual(k.gorsel, "/calisma/auzef--cocuk-gelisimi-uygulamalari-i/gorsel/" + k.no + ".webp");
    }
  }
});
