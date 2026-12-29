// Sesli anlat sınaması: okunan cümle ile vurgulanan metin aynı mı, vurgu görünür metinde mi, sayfa zıplıyor mu.
// Kullanım: PW=<chrome yolu> node scripts/okuma-sina.mjs <calisma sayfası URL> [konu sırası]  (yerel: npm run dev, canlı: site adresi)
import { chromium } from "playwright";
const URL = process.argv[2];
const SIRA = Number(process.argv[3] ?? 0);
const b = await chromium.launch(process.env.PW ? { executablePath: process.env.PW } : {});
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await p.addInitScript(() => {
  // Sahte konuşma motoru: her cümle 500 ms sürer, okunan metni sırayla kaydeder.
  window.__okunan = [];
  window.__baslangic = [];
  window.__sure = 500;
  window.__gecis = [];
  class U extends EventTarget {
    constructor(t) { super(); this.text = t; }
    fire(ad) { this.dispatchEvent(new Event(ad)); this["on" + ad]?.({ error: "" }); }
  }
  window.SpeechSynthesisUtterance = U;
  const s = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    getVoices: () => [{ lang: "tr-TR", name: "Yelda", default: true, localService: true, voiceURI: "Yelda" }],
    addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
    // Gerçek motor gibi kuyruk: konuşma sürerken gelen cümle sıraya girer, boşluksuz başlar.
    q: [],
    cancel() { this.speaking = false; this.q = []; clearTimeout(this.t); },
    oynat() {
      const u = this.q.shift();
      if (!u) { this.speaking = false; return; }
      this.speaking = true; window.__baslangic.push(performance.now());
      // Okunan metin, motorun gerçekten başladığı anda (start olayı) kaydedilir.
      setTimeout(() => { window.__okunan.push(u.text); u.fire("start"); }, 10);
      this.t = setTimeout(() => { window.__gecis.push(this.q.length > 0); u.fire("end"); this.oynat(); }, window.__sure);
    },
    speak(u) { this.q.push(u); if (!this.speaking) this.oynat(); },
  };
  Object.defineProperty(window, "speechSynthesis", { value: s, configurable: true });
});
await p.goto(URL, { waitUntil: "networkidle" });
await p.waitForTimeout(1500);
const btn = p.locator("[data-ak-oku]").nth(SIRA);
const no = await btn.getAttribute("data-ak-oku");
const yapi = await p.evaluate((no) => ({
  anlatimKopyasi: document.querySelectorAll(`#ak-${CSS.escape(no)} .co-ak-anlatim`).length,
  ayniIdSayisi: document.querySelectorAll(`[id="ak-${no}"]`).length,
}), no);
console.log("KONU", no, JSON.stringify(yapi));
await btn.scrollIntoViewIfNeeded();
await btn.click();
const sonuc = [];
for (let i = 0; i < 8; i++) {
  await p.waitForTimeout(550);
  sonuc.push(await p.evaluate((no) => {
    const h = CSS.highlights?.get("konu-okunan");
    const r = h ? [...h][0] : null;
    const kap = r?.startContainer?.parentElement ?? null;
    const rect = r?.getBoundingClientRect();
    const kok = document.querySelector(`#ak-${CSS.escape(no)} .co-ak-anlatim`);
    return {
      y: Math.round(scrollY),
      okunan: (window.__okunan.at(-1) || "").trim().slice(0, 50),
      vurgu: r ? r.toString().trim().slice(0, 50) : null,
      bagli: r ? r.startContainer.isConnected : null,
      gorunurMetin: kap ? kap.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : null,
      kokIcinde: kap && kok ? kok.contains(kap) : null,
      ust: rect ? Math.round(rect.top) : null,
      genislik: rect ? Math.round(rect.width) : null,
    };
  }, no));
}
for (const [i, s] of sonuc.entries()) console.log("T" + i, JSON.stringify(s));
// Hata ölçütleri
const hatalar = [];
for (const s of sonuc) {
  if (!s.vurgu) hatalar.push("vurgu yok");
  else if (s.okunan && !s.okunan.startsWith(s.vurgu.slice(0, 20)) && !s.vurgu.startsWith(s.okunan.slice(0, 20))) hatalar.push(`okunan≠vurgu: "${s.okunan}" / "${s.vurgu}"`);
  if (s.bagli === false) hatalar.push("vurgu kopmuş düğümde");
  if (s.gorunurMetin === false) hatalar.push("vurgu gizli metinde");
  if (s.kokIcinde === false) hatalar.push("vurgu başka kökte");
  if (s.ust !== null && (s.ust < 0 || s.ust > 844)) hatalar.push(`vurgu ekran dışında top=${s.ust}`);
}
const ziplama = sonuc.slice(1).filter((s, i) => Math.abs(s.y - sonuc[i].y) > 400).length;
if (ziplama) hatalar.push(`${ziplama} büyük kaydırma`);
// Cümleler arası boşluk: sahte cümle 500 ms; başlangıçlar arası 700 ms'yi aşarsa okuyucu bekletiyor demektir.
const bosluk = await p.evaluate(() => window.__baslangic.slice(1).map((t, i) => Math.round(t - window.__baslangic[i] - window.__sure)));
console.log("BOSLUK_MS", JSON.stringify(bosluk));
if (bosluk.some((ms) => ms > 200)) hatalar.push(`cümle arası boşluk ${Math.max(...bosluk)} ms`);
const gecis = await p.evaluate(() => window.__gecis);
const kuyruksuz = gecis.filter((x) => !x).length;
console.log("GECIS kuyrukta", gecis.length - kuyruksuz, "/", gecis.length);
if (kuyruksuz > 0) hatalar.push(`${kuyruksuz} geçişte sonraki cümle kuyrukta değildi (motor boşta bekledi)`);
// Numaralı liste: listesi olan ilk konuyu hızlı okut, maddeler numarasıyla okunmalı.
const listeSira = await p.evaluate(() => [...document.querySelectorAll("[data-ak-oku]")].findIndex((b) =>
  document.querySelector(`#ak-${CSS.escape(b.dataset.akOku)} .co-ak-anlatim ol > li`)));
if (listeSira >= 0) {
  await p.evaluate(() => { window.__sure = 20; window.__okunan = []; window.__baslangic = []; });
  await p.locator("[data-ak-oku]").nth(listeSira).click();
  await p.waitForTimeout(8000);
  const beklenen = await p.evaluate((i) => {
    const b = document.querySelectorAll("[data-ak-oku]")[i];
    const li = document.querySelector(`#ak-${CSS.escape(b.dataset.akOku)} .co-ak-anlatim ol > li`);
    return { ilkMadde: li.textContent.trim().slice(0, 25), okunanNumarali: window.__okunan.filter((t) => /^\d+, /.test(t)).slice(0, 3) };
  }, listeSira);
  console.log("LISTE", JSON.stringify(beklenen));
  if (!beklenen.okunanNumarali.length) hatalar.push("liste numarası okunmadı");
} else console.log("LISTE yok");
await p.screenshot({ path: "/tmp/okuma_test.png" });
console.log(hatalar.length ? "HATA " + [...new Set(hatalar)].join(" | ") : "TAMAM");
await b.close();
process.exit(hatalar.length ? 1 : 0);
