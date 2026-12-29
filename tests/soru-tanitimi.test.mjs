import assert from "node:assert/strict";
import { test } from "node:test";
import { soruTanitiminiTemizle } from "../src/lib/soru-tanitimi.ts";
test("yalnız tanıtım etiketini temizler; soru, kaynak ve gerekli görsel kalır", () => {
  const gorsel = '<img src="https://lolonolo.com/wp-content/uploads/soru.png" />';
  const kaynak = '<a href="https://lolonolo.com/sorular">Özgün kaynak</a>';
  assert.equal(soruTanitiminiTemizle("Lolonolo Ek Soru :  Hangisi doğrudur?"), "Ek soru: Hangisi doğrudur?");
  assert.equal(soruTanitiminiTemizle("<p>Lolonolo Ek Soru: Bir soru</p>" + gorsel + kaynak), "<p>Ek soru: Bir soru</p>" + gorsel + kaynak);
  assert.equal(soruTanitiminiTemizle("Lolonolo, kaynak sitesidir. " + kaynak), "Lolonolo, kaynak sitesidir. " + kaynak);
  const once = soruTanitiminiTemizle("Lolonolo Ek Soru: Örnek");
  assert.equal(soruTanitiminiTemizle(once), once);
});
