import { readFileSync } from "node:fs";
import { yildizAnahtari, yildizAyristir, yildizlariBirlestir } from "./yildiz";
import { describe, expect, it } from "vitest";
import { kavramMotoru, htmlKavramlariniSar, metinKavramlariniSar } from "./kavram";
import { ManifestSemasi, PaketSemasi, UnitePaketiSemasi, eksikKavramlariTamamla, satirBul, unitePaketiHazirla } from "./sema";
import { UnitLruCache, canPrefetchNextUnit, formatUnitHash, parseUnitHash } from "./unite-onbellek";
import { demirBul, demirle, vurgulariBirlestir, vurgulariOku } from "./vurgu";
import { mdHtml } from "./akis";

describe("satirBul", () => {
  const s = [{ bas: 0 }, { bas: 10 }, { bas: 25 }];
  it("finds the playing line", () => {
    expect(satirBul(s, 0)).toBe(0);
    expect(satirBul(s, 24.9)).toBe(1);
    expect(satirBul(s, 99)).toBe(2);
    expect(satirBul(s, -1)).toBe(-1);
  });
});

describe("kavramMotoru", () => {
  const m = kavramMotoru([
    { terim: "Hukuk kuralı", tanim: "x", konu: "1.1", kaynak: "etkinlik" },
    { terim: "Devlet", tanim: "y", konu: "1.2", kaynak: "kitap" },
  ]);
  it("matches inflected forms with Turkish casing", () => {
    const metin = "HUKUK KURALLARININ yaptırımı DEVLET eliyle";
    const e = m.eslestir(metin);
    expect(e.map((x) => metin.slice(x.bas, x.son))).toEqual(["HUKUK KURALLARININ", "DEVLET"]);
  });
  it("ignores partial words", () => {
    expect(m.eslestir("Kamu devletçilik")).toHaveLength(0);
    expect(m.eslestir("ödevlet")).toHaveLength(0);
  });
  it("matches one-word terms only as whole words", () => {
    const k = kavramMotoru([{ terim: "Hukuk", tanim: "x", konu: "1.1", kaynak: "etkinlik" }]);
    expect(k.eslestir("Hukukun Temel Kavramları, hukuki işlem")).toHaveLength(0);
    expect(k.eslestir("Hukuk ve hukuklar")).toHaveLength(2);
  });
  it("matches regex punctuation literally and decodes one layer before wrapping", () => {
    const motor = kavramMotoru([{ terim: "C++ & F.", tanim: "x", konu: "1.1", kaynak: "kitap" }]);
    expect(motor.eslestir("C++ & Fa")).toHaveLength(0);
    expect(htmlKavramlariniSar("<p>C++ &amp; F. &amp;lt;</p>", motor)).toBe(
      '<p><button type="button" class="co-kavram" data-k="0">C++ &amp; F.</button> &amp;lt;</p>',
    );
  });
  it("wraps terms deterministically in HTML and plain text without touching headings or buttons", () => {
    const html = '<h4 class="co-ak-h">Devlet başlığı</h4><p>Devlet içinde hukuk kurallarının yeri vardır ve devlet korur.</p>';
    const sarili = htmlKavramlariniSar(html, m);
    expect(sarili).toContain('<h4 class="co-ak-h">Devlet başlığı</h4>');
    expect(sarili.match(/class="co-kavram"/g)).toHaveLength(2);
    const satirSarili = metinKavramlariniSar("Devlet ve hukuk kurallarının ilişkisi devlet ile sürer.", m);
    expect(satirSarili.match(/class="co-kavram"/g)).toHaveLength(2);
  });
  it("populates fallback concepts from bold Markdown terms when unit kavramlar is empty", () => {
    const tamam = eksikKavramlariTamamla(
      [
        {
          no: "1.1",
          anlatim: "**Toplumsallaşma** bireyin içinde yaşadığı toplumun norm ve değerlerini öğrenme sürecidir.",
        },
      ],
      [],
    );
    expect(tamam).toHaveLength(1);
    expect(tamam[0].terim).toBe("Toplumsallaşma");

    const duzMetin = eksikKavramlariTamamla(
      [
        {
          no: "1.1",
          metin:
            "Anne-baba eğitimi; çocukların yetiştirilmesi ve aile ilişkilerinin sistemli biçimde geliştirilmesidir.",
        },
      ],
      [],
    );
    expect(duzMetin).toHaveLength(1);
    expect(duzMetin[0].terim).toBe("Anne-baba eğitimi");
  });
  it("projects the real ACCG4001 Unit 1 fallback from complete source sentences", () => {
    const raw = JSON.parse(readFileSync(
      new URL("../../../public/calisma/auzef/oyun-ve-oyun-terapisi/unite-01.json", import.meta.url),
      "utf8",
    ));
    expect(raw.kavramlar).toEqual([]);
    const prepared = unitePaketiHazirla(raw);
    const terms = ["Kendini İfade Etme", "Bilinç Dışına Erişim", "Doğrudan Öğretim", "Dolaylı Öğretim"];
    expect(prepared.kavramlar.map((k) => k.terim)).toEqual(terms);
    expect(UnitePaketiSemasi.parse(raw).kavramlar).toEqual(prepared.kavramlar);
    const source = raw.konular.find((k: { no: string }) => k.no === "1.3.1").metin as string;
    const lengths = [206, 143, 57, 127];
    prepared.kavramlar.forEach((k, i) => {
      expect(k.konu).toBe("1.3.1");
      expect(k.kaynak).toBe("kitap");
      expect(k.tanim).toHaveLength(lengths[i]);
      expect(k.tanim).toMatch(/\.$/);
      expect(source).toContain(`${k.terim}: ${k.tanim}`);
    });
    expect(prepared.sorular).toEqual(raw.sorular);
    expect(prepared.medyalar).toEqual(raw.medyalar);
  });

  it("does not invent definitions for labels, unfinished text or oversized sentences", () => {
    const terms = eksikKavramlariTamamla([{
      no: "1.1",
      metin: [
        "Örneğin; bu yalnızca bir açıklama örneği olarak verilmiştir.",
        "Kitap Önerisi:",
        "Bu satır bir kitap adı ve açıklamasıdır.",
        "Eksik Terim: " + "tamamlanmamış tanım ".repeat(15),
        "Uzun Terim: " + "tam bir cümle içinde duran sözcükler ".repeat(20) + "biter.",
        "Geçerli Terim: Bu terimin açıklaması eksiksiz bir cümleyle verilir. İkinci cümle ek bilgidir.",
      ].join("\n"),
    }], []);
    expect(terms).toEqual([{
      terim: "Geçerli Terim",
      tanim: "Bu terimin açıklaması eksiksiz bir cümleyle verilir.",
      konu: "1.1",
      kaynak: "kitap",
    }]);
    const authored = [{ terim: "Özel Terim", tanim: "Yazarın kendi tanımı", konu: "1.1", kaynak: "etkinlik" as const }];
    expect(eksikKavramlariTamamla([{ no: "1.1", metin: "Başka içerik" }], authored)).toBe(authored);
  });

});

describe("vurgu", () => {
  it("anchors by context", () => {
    const tam = "kanun yürürlüğe girer. sonra kanun iptal edilir.";
    const a = demirle(tam, 28, 33);
    expect(demirBul(tam, a)).toEqual([28, 33]);
  });
  it("skips invalid stored items and merges by id", () => {
    const depo = { getItem: () => JSON.stringify([{ id: "a" }, { id: "b", hedef: "s1", konu: null, exact: "x", prefix: "", suffix: "", sn: null, zaman: 1 }]) };
    expect(vurgulariOku("d", depo)).toHaveLength(1);
    const v = (id: string, z: number) => ({ id, hedef: "s1", konu: null, exact: "x", prefix: "", suffix: "", sn: null, zaman: z });
    const b = JSON.parse(vurgulariBirlestir(JSON.stringify([v("a", 1)]), JSON.stringify([v("a", 2), v("b", 1)])));
    expect(b).toHaveLength(2);
  });
});

describe("yıldızlı kavramlar", () => {
  const y = (terim: string, konu: string, zaman: number) => ({ terim, konu, zaman });
  it("parses valid items only and keys by anahtar", () => {
    expect(yildizAnahtari("ataturk-aof", "psikoloji")).toBe("yildizli-kavramlar-ataturk-aof-psikoloji");
    expect(yildizAyristir(JSON.stringify([y("Hukuk", "1.1", 1), { terim: "x" }, "z"]))).toHaveLength(1);
    expect(yildizAyristir("bozuk")).toEqual([]);
  });
  it("merges by concept, later wins", () => {
    const b = JSON.parse(yildizlariBirlestir(JSON.stringify([y("Hukuk", "1.1", 1)]), JSON.stringify([y("Hukuk", "1.1", 5), y("Devlet", "2.1", 2)])));
    expect(b).toHaveLength(2);
    expect(b.find((x: { terim: string }) => x.terim === "Hukuk").zaman).toBe(5);
  });
});

import { aramaYap, kitaptaParagraf, konuDurumu, sorulariKonuyaDagit, zayifKonular, uniteBaskiHtml, type AkisSoru } from "./akis";

describe("konu konu akışı", () => {
  const soru = (id: string, konu: string, text = "Soru metni burada yer alır"): AkisSoru => ({ id, no: 1, text, options: { A: "bir", B: "iki" }, answer: "A", explanation: "açıklama", konu });
  it("soruları tam konuya ve alt bölümde üst konuya dağıtır", () => {
    const h = sorulariKonuyaDagit([soru("a", "1.1"), soru("b", "1.3.9"), soru("c", "9.9")], ["1.1", "1.3"]);
    expect(h.get("1.1")?.map((q) => q.id)).toEqual(["a"]);
    expect(h.get("1.3")?.map((q) => q.id)).toEqual(["b"]);
  });
  it("zayıf konular: yanlışı olan ya da hiç çözülmeyen", () => {
    const qs = [soru("a", "1.1"), soru("b", "1.2"), soru("c", "1.3")];
    const cev = { a: { secim: "A", dogru: true }, b: { secim: "B", dogru: false } };
    const d = ["1.1", "1.2", "1.3"].map((n) => konuDurumu(n, qs.filter((q) => q.konu === n), cev));
    expect(zayifKonular(d).map((x) => x.no)).toEqual(["1.2", "1.3"]);
  });
  it("arama konu, kavram ve soru döndürür", () => {
    const konular = [{ no: "1.1", baslik: "Toplum nedir", unite: 1, sayfa: 1, html: "", metin: "", video: {} }];
    const r = aramaYap(konular, [{ terim: "Toplumsal yapı", tanim: "x", konu: "1.1", kaynak: "kitap" }], [soru("a", "1.1", "Toplum kavramı nedir")], "toplum");
    expect(r.map((x) => x.tur)).toEqual(["konu", "kavram", "soru"]);
    expect(aramaYap(konular, [], [], "t")).toEqual([]);
  });
  it("kitaptan dayanak paragrafını bulur", () => {
    const metin = "Kısa satır.\nSosyal izolasyon primatlar üzerinde ağır zararlar gösterir ve yavrulara kötü davranış doğurur.\nBaşka bir konuya ait uzun paragraf burada yer alıyor ve alakasız şeyler anlatıyor.";
    const p = kitaptaParagraf(metin, { text: "Sosyal izolasyon primatlar üzerinde hangi zararları gösterir", options: { A: "ağır zararlar" }, answer: "A" });
    expect(p).toContain("izolasyon");
  });
  it("yazdırma çıktısı cevap anahtarını sona koyar", () => {
    const k = { no: "1.1", baslik: "Giriş", unite: 1, sayfa: 1, html: "", metin: "kitap metni", video: {} };
    const html = uniteBaskiHtml(1, "Ünite", [k], [], new Map([["1.1", [soru("a", "1.1")]]]));
    expect(html.indexOf("Cevap anahtarı")).toBeGreaterThan(html.indexOf("Çıkmış sorular"));
  });
  it("baskıda gerçek seçenek anahtarları, şekil ve ayrı cevap anahtarı korunur", () => {
    const k = { no: "1.1", baslik: "Giriş", unite: 1, sayfa: 1, html: "", metin: "kitap", video: {}, gorsel: "/calisma/auzef/ders/gorsel/1.1.webp" };
    const q = { ...soru("a", "1.1"), options: { A: "Bir", C: "Üç", E: "Beş" }, answer: "C" };
    const html = uniteBaskiHtml(1, "Ünite", [k], [], new Map([["1.1", [q]]]), "anlatim");
    expect(html).toContain('src="/calisma/auzef/ders/gorsel/1.1.webp"');
    for (const key of ["A", "C", "E"]) expect(html).toContain(`class="co-baski-secenek-key">${key})</b>`);
    expect(html).not.toContain('class="co-baski-secenek-key">B)');
    expect(html).toContain("<b>1. C</b>");
    expect(html.indexOf("Cevap anahtarı")).toBeGreaterThan(html.indexOf("Çıkmış sorular"));
    const unsafe = uniteBaskiHtml(1, "Ünite", [{ ...k, gorsel: "javascript:alert(1)" }], [], new Map(), "anlatim");
    expect(unsafe).not.toContain("javascript:");
    const relocated = "/medya/gorsel/" + "a".repeat(64) + ".webp";
    const yeni = uniteBaskiHtml(1, "Ünite", [{ ...k, gorsel: relocated }], [], new Map(), "anlatim");
    expect(yeni).toContain(`src="${relocated}"`);
    for (const invalid of ["/medya/gorsel/abc.webp", "https://other.example" + relocated, relocated + "?x=1", "/medya/gorsel/../" + "a".repeat(64) + ".webp"]) {
      const blocked = uniteBaskiHtml(1, "Ünite", [{ ...k, gorsel: invalid }], [], new Map(), "anlatim");
      expect(blocked).not.toContain("co-baski-gorsel");
    }
  });
  it("konu anlatımı sekmesinden yazdırınca anlatımın tamamını basar, özeti basmaz", () => {
    const k = { no: "1.1", baslik: "Giriş", unite: 1, sayfa: 1, html: "", metin: "kitap", video: {}, anlatim: "**Uzun** anlatım metni", calisma: { ozet: "Kısa özet cümlesi" } };
    const anlatim = uniteBaskiHtml(1, "Ünite", [k], [], new Map(), "anlatim");
    expect(anlatim).toContain("<strong>Uzun</strong> anlatım metni");
    expect(anlatim).not.toContain("Kısa özet cümlesi");
    expect(uniteBaskiHtml(1, "Ünite", [k], [], new Map(), "ozet")).toContain("Kısa özet cümlesi");
  });
});

describe("mdHtml", () => {
  it("renders italic, bold, headings and lists without leaving Markdown marks", () => {
    const html = mdHtml("### Alt başlık\n\n**Bouglé**'nın *Qu’est-ce que la sociologie?* eseri\n\n1. **Bir**: açıklama\n2. İki");
    expect(html).toContain('<h4 class="co-ak-h">Alt başlık</h4>');
    expect(html).toContain("<em>Qu’est-ce que la sociologie?</em>");
    expect(html).toContain('<ol class="co-ak-liste">');
    expect(html).not.toMatch(/\*|###/);
  });
  it("keeps the number of a sentence that starts with an ordinal", () => {
    expect(mdHtml("19. yüzyıl hızlı geçti.")).toBe("<p>19. yüzyıl hızlı geçti.</p>\n");
  });
  it("turns yokla blocks into details elements with the answer inside", () => {
    const html = mdHtml("Giriş\n\n:::yokla\nLogo markanın tamamı mıdır?\n\n- A) Evet\n- B) Hayır\n---\nHayır, **logo** yalnız bir göstergedir.\n:::\n\nSon paragraf");
    expect(html).toContain('<details class="co-yokla"><summary>');
    expect(html).toContain("Logo markanın tamamı mıdır?");
    expect(html).toContain('<div class="co-yokla-cevap"><p>Hayır, <strong>logo</strong> yalnız bir göstergedir.</p>');
    expect(html).toContain("Son paragraf");
    expect(html).not.toMatch(/:::|YOKLAKUTU/);
  });
  it("renders open-ended questions as a self-check list without any ready answer", () => {
    const html = mdHtml(":::acik\nMarkayı kendi cümlenle anlat.\n---\n- Tanımı kendi sözlerinle yazdın mı? [1.1.9]\n- Bir örnek verdin mi?\n:::");
    expect(html).toContain("Cevabını kontrol et");
    expect(html).toContain('<input type="checkbox" data-kontrol="');
    expect(html).toContain('data-konu-git="1.1.9"');
    expect(html).not.toContain("details");
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
  });
  it("ignores a topic reference that is not a plain topic number", () => {
    const html = mdHtml(':::acik\nSoru?\n---\n- Madde mi? [x" onclick="1]\n:::');
    expect(html).not.toContain("data-konu-git");
    expect(html).not.toMatch(/<[^>]*onclick/);
  });
  it("collects all answers of a section behind one Cevapları göster", () => {
    const html = mdHtml(":::cevaplar\n1. **Cevap:** B\n2. **Cevap:** D\n:::");
    expect(html).toContain('<details class="co-yokla co-cevaplar">');
    expect(html).toContain("Cevapları göster");
    expect(html).not.toContain(":::");
  });
  it("shows raw HTML and links from generated text as plain text", () => {
    const html = mdHtml('<script>alert(1)</script> [bağlantı](https://ornek.test) <b onclick="x">kalın</b>');
    expect(html).not.toMatch(/<script|<a |<b /);
    expect(html).toContain("bağlantı");
  });
  it("preserves optional dersBilgisi in PaketSemasi", () => {
    const p = PaketSemasi.parse({
      ders: "tasarim-uygulamasi-i",
      uni: "anadolu-aof",
      uretim: "2026-11-27",
      dersBilgisi: "## Vize\n\n10 soru e-Portfolyo üzerinden.",
      medyalar: [],
      uniteler: [{ no: 5, baslik: "Kurum Kimliği Araçları", konular: ["5.1"] }],
      konular: [{ no: "5.1", baslik: "Kuramdan Uygulamaya", unite: 5, sayfa: 126, html: "", metin: "metin" }],
      kavramlar: [],
      sorular: { "5": ["git411u-u5-01"] },
    });
    expect(p.dersBilgisi).toContain("e-Portfolyo");
  });
});

describe("UnitLruCache, Wi-Fi prefetch and URL hash location", () => {
  it("keeps at most 2 units in memory and evicts the least recently used unit", () => {
    const cache = new UnitLruCache<string>(2);
    cache.set(1, "u1");
    cache.set(2, "u2");
    expect(cache.keys()).toEqual([1, 2]);
    // Accessing unit 1 refreshes it, so adding unit 3 evicts unit 2
    expect(cache.get(1)).toBe("u1");
    cache.set(3, "u3");
    expect(cache.size).toBe(2);
    expect(cache.has(2)).toBe(false);
    expect(cache.keys()).toEqual([1, 3]);
  });

  it("allows idle prefetch only on Wi-Fi when saveData is off", () => {
    expect(canPrefetchNextUnit({ connection: { type: "wifi", saveData: false } })).toBe(true);
    expect(canPrefetchNextUnit({ connection: { type: "wifi", saveData: true } })).toBe(false);
    expect(canPrefetchNextUnit({ connection: { type: "cellular", saveData: false } })).toBe(false);
    expect(canPrefetchNextUnit({})).toBe(false);
  });

  it("parses and formats unit/section hashes", () => {
    expect(formatUnitHash(3, "sorular")).toBe("#unite-03/sorular");
    expect(parseUnitHash("#unite-03/sorular", [1, 2, 3, 4])).toEqual({ unite: 3, bolum: "sorular" });
    expect(parseUnitHash("#unite-01/dokum", [1, 2])).toEqual({ unite: 1, bolum: "dokum" });
    expect(parseUnitHash("#unite-99/sorular", [1, 2])).toBeNull();
  });

  it("parses manifest and per-unit bundle schemas", () => {
    const m = ManifestSemasi.parse({
      ders: "psikoloji",
      uni: "ataturk-aof",
      uretim: "2026-12-01",
      konuSayisi: 10,
      medyalar: [],
      uniteler: [
        {
          no: 1,
          kod: "01",
          baslik: "Giriş",
          adres: "/calisma/ataturk-aof/psikoloji/unite-01.json",
          boyut: 12000,
          sure: 300,
          videoId: "abc",
          konular: ["1.1"],
          konuBasliklari: [{ no: "1.1", baslik: "Psikoloji", sayfa: 1 }],
          soruSayisi: 5,
        },
      ],
    });
    expect(m.uniteler[0].kod).toBe("01");
    const u = UnitePaketiSemasi.parse({
      ders: "psikoloji",
      uni: "ataturk-aof",
      unite: 1,
      baslik: "Giriş",
      medyalar: [],
      konular: [{ no: "1.1", baslik: "Psikoloji", unite: 1, sayfa: 1, anlatim: "Konu açıklaması" }],
      kavramlar: [{ terim: "Davranış", tanim: "Gözlenen etkinlik", konu: "1.1", kaynak: "etkinlik" }],
      sorular: [],
    });
    expect(u.konular[0].metin).toBe("Konu açıklaması");
    const uFast = unitePaketiHazirla({
      ders: "psikoloji",
      uni: "ataturk-aof",
      unite: 1,
      baslik: "Giriş",
      medyalar: [],
      konular: [{ no: "1.1", baslik: "Psikoloji", unite: 1, sayfa: 1, anlatim: "Konu açıklaması" }],
      kavramlar: [{ terim: "Davranış", tanim: "Gözlenen etkinlik", konu: "1.1", kaynak: "etkinlik" }],
      sorular: [],
    });
    expect(uFast.konular[0].metin).toBe("Konu açıklaması");
  });
});
