// Çalışma odası denetimi: paket (src/data/calisma-odasi/<ders>.json) için döküm etiketleme ve çalışma malzemesi eksiklerini sayar.
// Sıfır hata hedeflenmez; amaç sayıların görünür olması. Çıktı: docs/denetim/calisma-odasi-<tarih>.md ve .json.
//   node scripts/calisma-odasi-denetle.mjs [ders ...]     (npm run calisma:denetle)
// Custom packages write into their own denetim/ unless CALISMA_RAPOR_DIZIN is set.
// Hakem uyuşması: data/calisma-odasi/hakem/<ders>-<video>.json varsa (scripts/calisma-odasi-hakem.mjs) raporlanır.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { ATLA_RE } from "./lib/konu-esle.mjs";

const kok = resolve(import.meta.dirname, "..");
const paketDizin = process.env.CALISMA_PAKET ? resolve(process.env.CALISMA_PAKET) : join(kok, "src", "data", "calisma-odasi");
const publicPaketDizin = process.env.CALISMA_PUBLIC_PAKET
  ? resolve(process.env.CALISMA_PUBLIC_PAKET)
  : process.env.CALISMA_PAKET
    ? join(paketDizin, "calisma")
    : join(kok, "public", "calisma");
// Keep reports from an explicitly supplied package beside that package, not in the canonical audit.
const raporDizin = process.env.CALISMA_RAPOR_DIZIN
  ? resolve(process.env.CALISMA_RAPOR_DIZIN)
  : process.env.CALISMA_PAKET
    ? join(paketDizin, "denetim")
    : join(kok, "docs", "denetim");
const tarih = new Date().toISOString().slice(0, 10);
const tr = (s) => s.toLocaleLowerCase("tr");
const secili = process.argv.slice(2);
// Explicit release check: compare the generated room with the accepted current catalogue.
// The default portfolio audit and its report format remain unchanged.
if (secili[0] === "--kitap-kapsam") {
  const [, katalogYolu, odaYolu, kip = "metin"] = secili;
  if (!katalogYolu || !odaYolu || !["metin", "ses"].includes(kip)) {
    console.error("Kullanım: calisma-odasi-denetle.mjs --kitap-kapsam <konular.json> <oda-paket-dizini> [metin|ses]");
    process.exit(2);
  }
  const oku = (p) => JSON.parse(readFileSync(p, "utf8"));
  const katalog = oku(katalogYolu);
  const manifest = oku(join(odaYolu, "manifest.json"));
  const duz = (s) => String(s ?? "").normalize("NFKC").toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const tumKonular = (a) => a.flatMap((k) => [k, ...tumKonular(k.alt ?? [])]);
  const ayniListe = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
  const hatalar = [];
  const sesBekliyor = [];
  const medyaHatasi = [];
  const semaBekliyor = [];
  const bulgular = [];
  const beklenen = katalog.uniteler.map((u) => u.unite);
  const katalogDers = katalogYolu.split("/").at(-1)?.replace(/\.json$/, "");
  if (manifest.ders !== katalogDers || !ayniListe(manifest.uniteler.map((u) => u.no), beklenen)) {
    hatalar.push("Ders kimliği veya ünite dizisi güncel kitapla aynı değil.");
  }
  // A text delivery must not bring back legacy podcasts or reference videos.
  if (kip === "metin" && (manifest.medyalar ?? []).length) medyaHatasi.push("Metin paketinde eski medya bulunuyor.");
  for (const u of katalog.uniteler) {
    const no = u.unite;
    const od = manifest.uniteler.find((p) => p.no === no);
    const dosya = join(odaYolu, "unite-" + String(no).padStart(2, "0") + ".json");
    if (!od || !existsSync(dosya)) {
      hatalar.push("Eksik ünite dosyası: " + no);
      continue;
    }
    const p = oku(dosya);
    // PDF extraction can emit a subheading late. The native room follows its numbered hierarchy.
    const ks = tumKonular(u.konular ?? []).sort((a, b) => a.no.localeCompare(b.no, "tr", { numeric: true }));
    const idler = ks.map((k) => k.no);
    if (p.uni !== manifest.uni || p.ders !== manifest.ders || p.unite !== no ||
        duz(p.baslik) !== duz(u.baslik) || !ayniListe(p.konular.map((k) => k.no), idler)) {
      hatalar.push("Kitap başlığı/konu sırası uyuşmuyor: ünite " + no);
      continue;
    }
    for (const [i, k] of p.konular.entries()) {
      if (duz(k.baslik) !== duz(ks[i].baslik)) hatalar.push("Kitap konu başlığı farklı: " + k.no);
      const metin = String(k.anlatim ?? k.metin ?? "").trim();
      if (duz(metin).split(/\s+/).filter(Boolean).length < 60) hatalar.push("Konu anlatımı eksik ya da çok kısa: " + k.no);
      if (duz(k.calisma?.ozet).split(/\s+/).filter(Boolean).length < 12) hatalar.push("Konu özeti eksik: " + k.no);
    }
    if (!p.kavramlar?.length) hatalar.push("Kavram dizini boş: ünite " + no);
    if (!p.konular.some((k) => String(k.gorsel ?? "").toLowerCase().split("?")[0].endsWith(".webp"))) semaBekliyor.push(no);
    const eslesen = new Set();
    for (const m of p.medyalar ?? []) {
      if (kip === "metin") {
        medyaHatasi.push("Metin paketinde medya bulunuyor: ünite " + no);
        break;
      }
      let url;
      try { url = new URL(m.kaynak); } catch {}
      if (m.tur !== "ses" || !url || url.protocol !== "https:" || url.hostname !== "medya.zeki.website" ||
          !url.pathname.toLowerCase().endsWith(".m4a") ||
          typeof m.sure !== "number" || m.sure <= 0 || (m.unite && m.unite !== no)) {
        medyaHatasi.push("Doğrulanmamış medya: ünite " + no);
        continue;
      }
      let son = 0;
      const satirlar = m.satirlar ?? [];
      if (!satirlar.length || satirlar.some((s) => {
        const yanlis = !Number.isFinite(s.bas) || !Number.isFinite(s.bit) || s.bas < son - .025 ||
          s.bit <= s.bas || s.bit > m.sure + .1 || (s.u && s.u !== no) || (s.konu && !idler.includes(s.konu));
        son = s.bit;
        return yanlis;
      }) || son < m.sure - 5) {
        medyaHatasi.push("Kayıt dökümü yok ya da zaman kodu geçersiz: ünite " + no);
        continue;
      }
      for (const s of satirlar) if (s.konu) eslesen.add(s.konu);
    }
    const noksan = idler.filter((k) => !eslesen.has(k));
    if (noksan.length) sesBekliyor.push({ unite: no, konular: noksan });
    bulgular.push({ unite: no, konu: idler.length, kavram: p.kavramlar?.length ?? 0, sesliKonu: eslesen.size });
  }
  const konuSayisi = katalog.uniteler.reduce((s, u) => s + tumKonular(u.konular ?? []).length, 0);
  if (manifest.konuSayisi !== konuSayisi) hatalar.push("Manifest konu sayısı güncel kitapla aynı değil.");
  const ok = !hatalar.length && !medyaHatasi.length && (kip === "metin" || (!sesBekliyor.length && !semaBekliyor.length));
  console.log(JSON.stringify({ ok, kip, hatalar, medyaHatasi, sesBekliyor, semaBekliyor, bulgular }, null, 2));
  process.exit(ok ? 0 : 1);
}

const dersler = (secili.length ? secili : readdirSync(paketDizin).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5))).sort();

const akraba = (a, b) => a === b || a.startsWith(b + ".") || b.startsWith(a + ".");
const ESIK_DUSUK_G = 0.5;
const KISA_OZET = 40;
const MIN_METIN = 200; // etkinlik_uret.py ile aynı: bundan kısa konu için malzeme üretilmez

const rapor = [];
let toplamBosYaprak = 0;
let toplamBosBaslik = 0;
for (const ders of dersler) {
  const p = JSON.parse(readFileSync(join(paketDizin, `${ders}.json`), "utf8"));
  const idx = new Map(p.konular.map((k, i) => [k.no, i]));
  const baslikDugumu = (k) => p.konular.some((x) => x.no.startsWith(k.no + "."));
  const icerikVar = (k) => Boolean((k.metin ?? "").trim() || (k.html ?? "").trim() || (k.anlatim ?? "").trim() || k.calisma || k.gorsel);
  const bosBaslik = p.konular.filter((k) => baslikDugumu(k) && !icerikVar(k)).map((k) => k.no);
  const bosYaprak = p.konular.filter((k) => !baslikDugumu(k) && !icerikVar(k)).map((k) => k.no);
  toplamBosYaprak += bosYaprak.length;
  toplamBosBaslik += bosBaslik.length;
  const uygun = (k) => !baslikDugumu(k) && !ATLA_RE.test(tr(k.baslik)) && ((k.metin?.length ?? 0) >= MIN_METIN || k.calisma || k.anlatim);
  const uretilebilir = (k) => !baslikDugumu(k) && !ATLA_RE.test(tr(k.baslik)) && (k.metin?.length ?? 0) >= MIN_METIN;
  const r = {
    ders,
    konuSayisi: p.konular.length,
    baslikSayisi: p.konular.filter(baslikDugumu).length,
    bosBaslik,
    bosYaprak,
    uygunKonu: p.konular.filter(uygun).length,
    videolar: [],
  };

  // medyalar: current packages (calisma-odasi-paketle.mjs); videolar: packages built before the media contract
  for (const v of p.medyalar ?? p.videolar ?? []) {
    const s = v.satirlar;
    const kapsanan = new Set(s.map((x) => x.konu));
    let gecis = 0;
    let geri = 0;
    let uniteGeri = 0;
    const siraBozuk = [];
    for (let i = 1; i < s.length; i++) {
      if (s[i].konu === s[i - 1].konu) continue;
      gecis++;
      if (idx.get(s[i].konu) < idx.get(s[i - 1].konu)) {
        geri++;
        const ua = p.konular[idx.get(s[i - 1].konu)].unite;
        const ub = p.konular[idx.get(s[i].konu)].unite;
        if (ub < ua) uniteGeri++;
        siraBozuk.push({ satir: i, kimden: s[i - 1].konu, kime: s[i].konu, tekrarKipi: !!s[i].t });
      }
    }
    const hakemYol = join(kok, "data", "calisma-odasi", "hakem", `${ders}-${v.id ?? v.kod}.json`);
    let hakem = null;
    if (existsSync(hakemYol) && s.length) {
      const h = JSON.parse(readFileSync(hakemYol, "utf8")).etiket;
      let tam = 0;
      let ak = 0;
      let say = 0;
      for (const x of s) {
        const e = h[String(x.i)];
        if (!e) continue;
        say++;
        if (e === x.konu) tam++;
        if (akraba(e, x.konu)) ak++;
      }
      hakem = { say, tam: say ? +(tam / say).toFixed(3) : null, akraba: say ? +(ak / say).toFixed(3) : null };
    }
    const uygunNolar = p.konular.filter(uygun).map((k) => k.no);
    r.videolar.push({
      kod: v.id ?? v.kod,
      satir: s.length,
      konusuz: s.filter((x) => !x.konu).length,
      konusuzBagli: s.filter((x) => x.y).length, // eşik altı, en yakın konuya bağlı
      dusukGuven: s.filter((x) => x.g < ESIK_DUSUK_G).length,
      geminiEtiketli: s.filter((x) => x.gm).length,
      tekrarKipiSatiri: s.filter((x) => x.t).length,
      gecis,
      geriGecis: geri,
      uniteGeriGecis: uniteGeri,
      siraBozukOrnek: siraBozuk.slice(0, 12),
      videodaGecmeyenKonu: uygunNolar.filter((n) => !kapsanan.has(n)),
      hakem,
    });
  }

  const eksik = p.konular.filter((k) => uretilebilir(k) && !k.calisma).map((k) => k.no);
  const ozetZayif = p.konular.filter((k) => k.calisma && (k.calisma.ozet ?? "").length < KISA_OZET).map((k) => k.no);
  const testsiz = p.konular.filter((k) => k.calisma && !(k.calisma.miniTest?.length) && uretilebilir(k)).map((k) => k.no);
  const kavramsiz = p.konular.filter((k) => k.calisma && !(k.calisma.kavramlar?.length) && (k.metin?.length ?? 0) >= 1500).map((k) => k.no);
  // Uzunluğa göre yetersiz: uzun konuda temel nokta ve mini test sayısı metnin genişliğini yansıtmıyor (eski sabit 5 ve 3)
  const yetersiz = p.konular
    .filter((k) => {
      const c = k.calisma;
      if (!c || (k.metin?.length ?? 0) < 3000) return false;
      const bekTn = Math.min(10, Math.ceil(k.metin.length / 1200));
      const bekMt = Math.min(8, Math.ceil(k.metin.length / 1500));
      return (c.temelNoktalar?.length ?? 0) < bekTn || (c.miniTest?.length ?? 0) < bekMt;
    })
    .map((k) => k.no);
  const ozetiDuzelt = (s) => String(s ?? "").normalize("NFKC").toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const ozetKopya = p.konular.filter((k) => {
    const ozet = ozetiDuzelt(k.calisma?.ozet);
    if (ozet.split(" ").length < 12) return false;
    return [k.anlatim, k.metin].some((metin) =>
      ` ${ozetiDuzelt(metin)} `.includes(` ${ozet} `));
  }).map((k) => k.no);
  r.calisma = { eksik, ozetZayif, ozetKopya, testsiz, kavramsiz, yetersiz };
  // Üretici betiğin okuyacağı istek: kanıtlanmış eksik veya kopya öğeler, ünite ve konu numarasıyla.
  const istek = {};
  for (const no of new Set([...eksik, ...ozetZayif, ...ozetKopya, ...testsiz, ...kavramsiz, ...yetersiz])) {
    const k = p.konular[idx.get(no)];
    if (uretilebilir(k)) (istek[k.unite] ??= []).push(no);
  }
  r.uretimIstegi = istek;
  rapor.push(r);
}

const dokumDenetim = (() => {
  if (!existsSync(publicPaketDizin)) return null;
  const args = ["-I", join(kok, "scripts", "calisma-odasi-dokum-denetle.py"), "--json", "--room-dir", paketDizin, "--public-dir", publicPaketDizin];
  const p = spawnSync("python3", args, { encoding: "utf8" });
  try {
    return { cikis: p.status ?? 1, veri: JSON.parse(p.stdout) };
  } catch {
    return { cikis: p.status ?? 1, veri: { ok: false, stderr: (p.stderr || p.stdout || "").trim() } };
  }
})();

mkdirSync(raporDizin, { recursive: true });
const jsonYol = join(raporDizin, `calisma-odasi-${tarih}.json`);
writeFileSync(
  jsonYol,
  JSON.stringify(
    {
      tarih,
      esikler: { dusukGuven: ESIK_DUSUK_G, kisaOzet: KISA_OZET, minMetin: MIN_METIN },
      ozet: {
        dersSayisi: rapor.length,
        bosYaprak: toplamBosYaprak,
        bosBaslik: toplamBosBaslik,
        ...(dokumDenetim?.veri
          ? {
              paketBosHata: dokumDenetim.veri.paketBosHata ?? null,
              beklenmeyenDokumsuzHata: dokumDenetim.veri.beklenmeyenDokumsuzHata ?? null,
              bilinenDokumsuzUnite: dokumDenetim.veri.bilinenDokumsuzUnite ?? null,
              kapsamDisiUnite: dokumDenetim.veri.kapsamDisi ?? null,
            }
          : {}),
      },
      ...(dokumDenetim?.veri ? { uniteDokumDenetimi: dokumDenetim.veri } : {}),
      dersler: rapor,
    },
    null,
    1,
  ) + "\n",
);

const liste = (a, n = 12) => (a.length ? a.slice(0, n).join(", ") + (a.length > n ? `, ... (+${a.length - n})` : "") : "yok");
let md = `# Çalışma odası denetimi (${tarih})\n\nSayılar hata listesi değil, durum göstergesidir. Başlık düğümleri (alt konusu olan konular) boş sayılmaz. Konusuz satır: konu atanamayan; bağlı: güven çok düşük olduğu için en yakın konuya bağlanan; düşük güven: güven puanı < ${ESIK_DUSUK_G}; hakem: bağımsız Gemini etiketiyle uyuşma (tam, kavram akrabası dahil).\n\n`;
md += `## Özet\n\n`;
md += `**Genel konu anlatımı durumu**: ${rapor.length} ders; boş yaprak konu: ${toplamBosYaprak} (başlık düğümleri: ${toplamBosBaslik}), ${toplamBosYaprak === 0 ? "sorun yok" : `${toplamBosYaprak} yaprak konu boş`}.\n\n`;
if (dokumDenetim?.veri && typeof dokumDenetim.veri.paketBosHata === "number") {
  const u = dokumDenetim.veri;
  md += `**Ünite paketi döküm kapısı**: paket senkron hatası ${u.paketBosHata}, beklenmeyen dökümsüz ${u.beklenmeyenDokumsuzHata}, bilinen dökümsüz ünite ${u.bilinenDokumsuzUnite}, medya kapsamı dışı ünite ${u.kapsamDisi}, dolu ya da medyasız ünite ${u.doluYaDaMedyasiz}.\n\n`;
  if (Array.isArray(u.bilinenDokumsuzDersler) && u.bilinenDokumsuzDersler.length) {
    for (const b of u.bilinenDokumsuzDersler) {
      md += `- Bilinen dökümsüz (${b.ders}, üniteler ${b.uniteler.join(", ")}): ${b.neden}\n`;
    }
    md += "\n";
  }
}
for (const r of rapor) {
  const v = r.videolar[0];
  md += `**${r.ders}**: ${r.konuSayisi} konu (${r.baslikSayisi} başlık, boş yaprak ${r.bosYaprak.length}), ${v?.satir ?? 0} satır; konusuz ${v?.konusuz ?? 0}, bağlı ${v?.konusuzBagli ?? 0}, düşük güven ${v?.dusukGuven ?? 0}, geri geçiş ${v?.geriGecis ?? 0}; hakem uyuşma ${v?.hakem ? `${Math.round(v.hakem.tam * 100)}% (akraba dahil ${Math.round(v.hakem.akraba * 100)}%)` : "yok"}; malzemesiz ${r.calisma.eksik.length}, zayıf özet ${r.calisma.ozetZayif.length}, uzunluğa göre yetersiz ${r.calisma.yetersiz.length}, testsiz ${r.calisma.testsiz.length}, kavramsız ${r.calisma.kavramsiz.length}.\n\n`;
}
for (const r of rapor) {
  md += `\n## ${r.ders}\n\nKonu ${r.konuSayisi} (uygun ${r.uygunKonu}, başlık düğümü ${r.baslikSayisi}, boş yaprak ${r.bosYaprak.length}${r.bosYaprak.length ? `: ${liste(r.bosYaprak)}` : ""}).\n`;
  for (const v of r.videolar) {
    md += `\n**Video ${v.kod}**: ${v.satir} satır, ${v.gecis} konu geçişi (${v.geriGecis} geri, ${v.uniteGeriGecis} ünite geri), Gemini etiketli ${v.geminiEtiketli}, tekrar kipinde ${v.tekrarKipiSatiri}.\n`;
    md += `\n- Videoda hiç geçmeyen konu: ${v.videodaGecmeyenKonu.length} (${liste(v.videodaGecmeyenKonu)})\n`;
    if (v.siraBozukOrnek.length) md += `- Sırası bozuk geçişler (ilk ${v.siraBozukOrnek.length}): ${v.siraBozukOrnek.map((x) => `${x.kimden}→${x.kime}@${x.satir}${x.tekrarKipi ? "*" : ""}`).join(", ")}  (* tekrar kipi)\n`;
  }
  md += `\n**Çalışma malzemesi**\n\n- Malzemesi olmayan konu: ${r.calisma.eksik.length} (${liste(r.calisma.eksik)})\n- Boş ya da çok kısa özet: ${r.calisma.ozetZayif.length} (${liste(r.calisma.ozetZayif)})\n- Anlatım veya kitap metninden birebir alınmış özet: ${r.calisma.ozetKopya.length} (${liste(r.calisma.ozetKopya)})\n- Uzunluğa göre yetersiz (uzun konuda az temel nokta ya da mini test): ${r.calisma.yetersiz.length} (${liste(r.calisma.yetersiz)})\n- Mini testi olmayan: ${r.calisma.testsiz.length} (${liste(r.calisma.testsiz)})\n- Kavramı olmayan (uzun konu): ${r.calisma.kavramsiz.length} (${liste(r.calisma.kavramsiz)})\n`;
}
writeFileSync(jsonYol.replace(/\.json$/, ".md"), md);
console.log(md.split("\n## ")[1]);
console.log(`yazıldı: ${join(raporDizin, `calisma-odasi-${tarih}`)}.{md,json}`);
if (dokumDenetim && (dokumDenetim.cikis !== 0 || !dokumDenetim.veri?.ok)) {
  console.error(
    `[calisma-odasi-denetle] Ünite paketi döküm kapısı başarısız: ${JSON.stringify(dokumDenetim.veri?.hatalar ?? dokumDenetim.veri)}`,
  );
  process.exit(1);
}
