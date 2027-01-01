// Started on every page from Layout.astro: registers the service worker, shows "Yeni sürüm hazır" when a new
// version waits while a learner is working; unoccupied public navigation updates automatically, marks the page while offline, dims links
// that will not open offline, warms department pages in the background and runs the download housekeeping.
import { bildir } from "../bildirim";
import { bakimPlanlayici } from "./on-plan-bakim";
import { anahtarUrl, dersKimligi, dersYolu } from "./anahtar";
import { CEVRIMDISI_OLAYI, bakim, destekVar, indirmeSuruyor, listele, surumleriUnut } from "./istemci";

const ISINMA_ANAHTARI = "cevrimdisi-bolumler";
const BAKIM_ANAHTARI = "cevrimdisi-son-bakim";
const BAKIM_ARALIGI = 30 * 60 * 1000;

const bosta = (is: () => void) =>
  typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(is, { timeout: 4000 }) : window.setTimeout(is, 1500);

// ---- "Yeni sürüm hazır" ----

let onayVerildi = false;
let otomatikSurum: string | null = null;
let etkilesimVar = false;
const ATLANAN_SURUM = "ao-son-otomatik-surum";
const SONRA_SURUM = "ao-sonra-surum";

function oturumOku(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function oturumYaz(key: string, value: string): boolean {
  try { sessionStorage.setItem(key, value); return true; } catch { return false; }
}

function izinKartiAcik(): boolean {
  return !!document.querySelector("[data-google-analytics-consent]:not([hidden])");
}

function yenilemeEngelli(): boolean {
  return indirmeSuruyor() || izinKartiAcik();
}

/** Do not reload or auto-activate from a course, study room, settings or other work session. */
function bosGezinme(): boolean {
  const p = location.pathname.split("/").filter(Boolean);
  return navigator.onLine && document.visibilityState === "visible" && !etkilesimVar
    && !yenilemeEngelli() && p.length <= 2 && !location.hash && !location.search
    && !document.querySelector("dialog[open], [contenteditable='true']:focus, input:focus, textarea:focus, select:focus")
    && !document.querySelector("form:focus-within");
}

function workerSor<T>(worker: ServiceWorker, mesaj: object): Promise<T | null> {
  return new Promise(resolve => {
    const kanal = new MessageChannel();
    const sure = setTimeout(() => { kanal.port1.close(); resolve(null); }, 1500);
    kanal.port1.onmessage = e => { clearTimeout(sure); kanal.port1.close(); resolve(e.data as T); };
    try { worker.postMessage(mesaj, [kanal.port2]); }
    catch { clearTimeout(sure); kanal.port1.close(); resolve(null); }
  });
}

function surumBandi(bekleyen: ServiceWorker, surum?: string): void {
  if (document.getElementById("surum-bandi") || (surum && oturumOku(SONRA_SURUM) === surum)) return;
  const bant = document.createElement("div");
  bant.id = "surum-bandi";
  bant.className = "surum-bandi print:hidden";
  bant.setAttribute("role", "status");
  const metin = document.createElement("span");
  metin.className = "min-w-0 flex-1 truncate";
  metin.textContent = "Yeni sürüm hazır";
  const yenile = document.createElement("button");
  yenile.type = "button";
  yenile.className = "surum-bandi-dugme";
  yenile.textContent = "Yenile";
  yenile.addEventListener("click", () => {
    if (yenilemeEngelli()) return;
    onayVerildi = true;
    yenile.disabled = true;
    bekleyen.postMessage({ tur: "atla" });
  });
  const kapat = document.createElement("button");
  kapat.type = "button";
  kapat.className = "surum-bandi-kapat";
  kapat.setAttribute("aria-label", "Sonra");
  kapat.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  kapat.addEventListener("click", () => {
    if (surum) oturumYaz(SONRA_SURUM, surum);
    bant.remove();
  });
  bant.toggleAttribute("data-indirme", indirmeSuruyor());
  bant.append(metin, yenile, kapat);
  document.body.append(bant);
}

function guncellemeyiIzle(kayit: ServiceWorkerRegistration): void {
  const gorulen = new WeakSet<ServiceWorker>();
  window.addEventListener(CEVRIMDISI_OLAYI, () => {
    document.getElementById("surum-bandi")?.toggleAttribute("data-indirme", indirmeSuruyor());
  });
  const uygunSurumuIsle = async (w: ServiceWorker) => {
    const bilgi = await workerSor<{ surum?: string }>(w, { tur: "surum" });
    const surum = bilgi?.surum;
    if (surum && bosGezinme() && oturumOku(ATLANAN_SURUM) !== surum) {
      otomatikSurum = surum;
      // The waiting worker also checks its trusted client URL and all other windows.
      const cevap = await workerSor<{ atlandi?: boolean; neden?: string }>(w, { tur: "otomatik-atla" });
      if (cevap?.atlandi) return;
      otomatikSurum = null;
      // Other tabs may be mid-study. Wait naturally rather than nag every safe catalog entry.
      if (cevap?.neden === "diger-pencere" && bosGezinme()) return;
    }
    surumBandi(w, surum);
  };
  const izle = (w: ServiceWorker | null) => {
    if (!w) return;
    const bak = () => {
      if (w.state === "installed" && navigator.serviceWorker.controller && !gorulen.has(w)) {
        gorulen.add(w);
        void uygunSurumuIsle(w);
      }
    };
    bak();
    w.addEventListener("statechange", bak);
  };
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    document.getElementById("surum-bandi")?.remove();
    // Never reload a page that acquired learner input while the worker was installing.
    if (onayVerildi) {
      onayVerildi = false;
      if (!yenilemeEngelli()) location.reload();
    } else if (otomatikSurum && bosGezinme() && oturumYaz(ATLANAN_SURUM, otomatikSurum)) {
      otomatikSurum = null;
      location.reload();
    }
    otomatikSurum = null;
  });
  izle(kayit.waiting);
  izle(kayit.installing);
  kayit.addEventListener("updatefound", () => izle(kayit.installing));
  // Long open tabs (a study session) look for a new version when they come back to the front.
  let son = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && navigator.onLine && Date.now() - son > 20 * 60 * 1000) {
      son = Date.now();
      void kayit.update().catch(() => undefined);
    }
  });
}

// ---- Offline marking ----

let indirilenler = new Set<string>();

async function indirilenleriOku(): Promise<void> {
  indirilenler = new Set((await listele()).map((m) => dersKimligi(m.uni, m.ders)));
}

/** True when the link's page has a stored copy (download, shell, department page, visited page). */
async function acilirMi(a: HTMLAnchorElement): Promise<boolean> {
  const d = dersYolu(a.pathname);
  if (d && indirilenler.has(dersKimligi(d.uni, d.ders))) return true;
  return !!(await caches.match(anahtarUrl(a.href)));
}

async function baglantilariIsaretle(): Promise<void> {
  const cevrimdisi = !navigator.onLine;
  const baglantilar = [...document.querySelectorAll<HTMLAnchorElement>("a[href^='/']")].filter((a) => a.origin === location.origin);
  if (!cevrimdisi) {
    for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-cevrimdisi-yok]")) {
      a.removeAttribute("data-cevrimdisi-yok");
      if (a.dataset.cevrimdisiBaslik === "1") {
        a.removeAttribute("title");
        delete a.dataset.cevrimdisiBaslik;
      }
    }
    return;
  }
  await indirilenleriOku();
  const sonuc = new Map<string, boolean>();
  for (const a of baglantilar) {
    if (/\.[a-z0-9]{1,8}$/i.test(a.pathname) || a.pathname.startsWith("/__")) continue;
    const anahtar = anahtarUrl(a.href);
    let acilir = sonuc.get(anahtar);
    if (acilir === undefined) {
      acilir = await acilirMi(a);
      sonuc.set(anahtar, acilir);
    }
    if (acilir) a.removeAttribute("data-cevrimdisi-yok");
    else {
      a.setAttribute("data-cevrimdisi-yok", "");
      if (!a.title) {
        a.title = "Bağlantı gelince açılır";
        a.dataset.cevrimdisiBaslik = "1";
      }
    }
  }
}

let ilkCevrimdisi = true;

function baglantiDurumu(): void {
  const cevrimdisi = !navigator.onLine;
  document.documentElement.toggleAttribute("data-cevrimdisi", cevrimdisi);
  if (cevrimdisi && ilkCevrimdisi) {
    ilkCevrimdisi = false;
    bildir({ metin: "Çevrimdışısın. İndirdiğin dersler çalışır, sohbet ve eşitleme bağlantı gelince sürer.", sure: 6000 });
  }
  void baglantilariIsaretle().catch(() => undefined);
}

// ---- Background work while online ----

/** Department pages: the learner's own university first, a batch per message, low network priority. */
function bolumleriIsit(kayit: ServiceWorkerRegistration): void {
  if (localStorage.getItem(ISINMA_ANAHTARI) === "kapali") return;
  const baglanti = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (baglanti?.saveData) return;
  // A department or course page names the learner's university: remember it for the next warming order.
  const parca = location.pathname.split("/").filter(Boolean);
  if (parca.length >= 2 && parca[0]) localStorage.setItem("cevrimdisi-son-uni", parca[0]);
  const istek = () => kayit.active?.postMessage({ tur: "isit", oncelik: localStorage.getItem("cevrimdisi-son-uni") ?? undefined, adet: 25 });
  navigator.serviceWorker.addEventListener("message", (e) => {
    const m = e.data as { tur?: string; kalan?: number; toplam?: number } | null;
    if (m?.tur !== "isinma") return;
    window.dispatchEvent(new CustomEvent("cevrimdisi:isinma", { detail: m }));
    if ((m.kalan ?? 0) > 0 && navigator.onLine && document.visibilityState === "visible") window.setTimeout(() => bosta(istek), 2000);
  });
  bosta(istek);
}

function bakimZamani(): boolean {
  try {
    const son = Number(localStorage.getItem(BAKIM_ANAHTARI) ?? 0);
    return Date.now() - son > BAKIM_ARALIGI;
  } catch { return true; }
}

/** No course/quiz, dialog, focused form or other browser window may be active during automatic refresh. */
async function icerikBakimiGuvenli(): Promise<boolean> {
  const p = location.pathname.split("/").filter(Boolean);
  const baglanti = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!navigator.onLine || document.visibilityState !== "visible" || baglanti?.saveData || p.length > 2 || p[0] === "calisma" || location.hash || location.search ||
      document.querySelector("dialog[open], [contenteditable='true']:focus, input:focus, textarea:focus, select:focus, form:focus-within")) return false;
  const worker = navigator.serviceWorker.controller;
  if (!worker) return false;
  const yanit = await workerSor<{ izin?: boolean }>(worker, { tur: "bakim-izin" });
  return yanit?.izin === true;
}

export async function cevrimdisiBaslat({ kaydet = true }: { kaydet?: boolean } = {}): Promise<void> {
  for (const olay of ["pointerdown", "keydown", "input", "submit"]) {
    window.addEventListener(olay, () => { etkilesimVar = true; }, { capture: true, passive: true, once: true });
  }
  baglantiDurumu();
  addEventListener("online", baglantiDurumu);
  addEventListener("offline", baglantiDurumu);
  window.addEventListener(CEVRIMDISI_OLAYI, () => !navigator.onLine && void baglantilariIsaretle());
  if (!kaydet || !destekVar()) return;
  let kayit: ServiceWorkerRegistration;
  try {
    kayit = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  } catch {
    return;
  }
  guncellemeyiIzle(kayit);
  await navigator.serviceWorker.ready;
  if (navigator.onLine) bolumleriIsit(kayit);
  const plan = bakimPlanlayici({
    uygun: () => navigator.onLine && document.visibilityState === "visible",
    zamani: bakimZamani,
    unut: () => { surumleriUnut(); window.dispatchEvent(new CustomEvent(CEVRIMDISI_OLAYI)); },
    bosta,
    guvenli: icerikBakimiGuvenli,
    basladi: () => { try { localStorage.setItem(BAKIM_ANAHTARI, String(Date.now())); } catch { /* private mode */ } },
    calis: () => bakim(icerikBakimiGuvenli),
    hata: (hata) => console.warn("Çevrimdışı bakım tamamlanamadı", hata),
  });
  // Safari/iOS has no reliable background sync: the next foreground/reconnect is the retry point.
  addEventListener("online", () => {
    // If the learner reconnects mid-quiz, the next safe navigation must still get the pending check.
    try { localStorage.removeItem(BAKIM_ANAHTARI); } catch { /* private mode */ }
    plan(true);
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") plan(false); });
  plan(false);
}
