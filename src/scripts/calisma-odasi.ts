// Study room controller: fetches only manifest.json on page load, then fetches the active unit file (unite-NN.json)
// on demand, keeps at most 2 units in memory (UnitLruCache), prefetches the next unit in requestIdleCallback only on
// Wi-Fi with saveData off, mounts the single-unit Base UI Tabs interface (CalismaOdasiUnite), and adapts BÖPEP
// LessonReader's IntersectionObserver + floating bottom-right mini-video dock.
import { escape } from "he";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import CalismaOdasiUnite, {
  type StudyRoomUnitHandle,
  type UnitProgressInfo,
} from "../components/CalismaOdasiUnite";
import { cevaplarOku, cevaplarYaz } from "../lib/calisma-durumu";
import { sorulariKonuyaDagit, uniteBaskiHtml } from "../lib/calisma-odasi/akis";
import { kavramMotoru } from "../lib/calisma-odasi/kavram";
import {
  STUDY_ROOM_STRINGS,
  type UnitSectionId,
} from "../lib/calisma-odasi/metinler";
import {
  ManifestSemasi,
  medyaAdi,
  medyaUniteyiKapsar,
  saatYaz,
  satirBul,
  unitePaketiHazirla,
  type CalismaKonu,
  type CalismaManifesti,
  type CalismaMedyasi,
  type CalismaSatiri,
  type CalismaUnitePaketi,
  type CalismaUniteSorusu,
} from "../lib/calisma-odasi/sema";
import {
  UnitLruCache,
  canPrefetchNextUnit,
  formatUnitHash,
  isUnitSectionId,
  parseUnitHash,
} from "../lib/calisma-odasi/unite-onbellek";
import { demirBul, demirle, vurgulariOku, vurgulariYaz, type Vurgu } from "../lib/calisma-odasi/vurgu";
import { yildizKimligi, yildizlariOku, yildizlariYaz, type Yildiz } from "../lib/calisma-odasi/yildiz";
import { katmanAc, katmanlariBagla } from "../lib/katman";
import { pipAcKapat, pipDestekli } from "./calisma-pip";
import { TopicReader } from "./konu-okuma";
import { speechSupported } from "../lib/speech-channel";
import { mountReadingBar } from "./okuma-cubugu";
import { mediaFailureNotice, type MediaFailure } from "../lib/calisma-odasi/media-status";

type YTOynatici = {
  getCurrentTime: () => number;
  seekTo: (sn: number, ileri: boolean) => void;
  playVideo: () => void;
  loadVideoById?: (id: string) => void;
  cueVideoById?: (id: string) => void;
  pauseVideo?: () => void;
  getPlayerState?: () => number;
  setPlaybackRate?: (hiz: number) => void;
  getPlaybackRate?: () => number;
};
type YTAyar = {
  videoId: string;
  playerVars?: Record<string, number | string>;
  events?: {
    onReady?: () => void;
    onError?: () => void;
    onStateChange?: (e: { data: number }) => void;
  };
};
type YTGlobal = { Player: new (el: string | HTMLElement, ayar: YTAyar) => YTOynatici };
declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
    __coBellek?: UnitLruCache<CalismaUnitePaketi>;
    coZaman?: (sn: number) => void;
  }
}

const tr = (s: string): string => s.toLocaleLowerCase("tr");
const azaltilmis = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
const SES_HIZLARI = [1, 1.25, 1.5, 1.75, 2, 0.85];
const HIZ_ANAHTARI = "calisma-ses-hizi";
const YATAY_ANAHTAR = "calisma-yatay-kaydirma";
const KUCUK_ANAHTAR = "calisma-video-kucuk";

async function readManifest(veriEl: HTMLElement): Promise<CalismaManifesti> {
  const src = veriEl.dataset.src;
  const raw: unknown = src
    ? await fetch(src).then((r) => {
        if (!r.ok) throw new Error(`Manifest load failed (${r.status})`);
        return r.json();
      })
    : JSON.parse(veriEl.textContent ?? "{}");
  return ManifestSemasi.parse(raw);
}

export async function calismaOdasiBaslat(): Promise<void> {
  const kok = document.getElementById("co");
  const veriEl = document.getElementById("co-veri");
  const uniteKokEl = document.getElementById("co-unite-kok");
  if (!kok || !veriEl || !uniteKokEl) return;

  let manifest: CalismaManifesti;
  try {
    manifest = await readManifest(veriEl);
  } catch {
    kok.setAttribute("data-veri-hatasi", "");
    const not = document.createElement("p");
    not.className = "co-veri-hatasi";
    not.setAttribute("role", "alert");
    not.textContent = STUDY_ROOM_STRINGS.unitLoadError;
    kok.prepend(not);
    return;
  }

  katmanlariBagla();
  const ders = manifest.ders;
  const dersAdi = kok.dataset.dersAdi ?? manifest.ders;
  const uni = kok.dataset.uni ?? manifest.uni;
  const dersKodu = `${uni}/${ders}`;
  const kitapIndir = kok.dataset.kitapIndir ?? "";
  const kitapBaslik = kok.dataset.kitapBaslik ?? STUDY_ROOM_STRINGS.downloadWorkbook;
  const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const ikon = (ad: string): string =>
    document.querySelector(`#co-simgeler [data-simge="${ad}"]`)?.innerHTML ?? "";

  const unitNos = manifest.uniteler.map((u) => u.no);
  const firstUnitNo = unitNos[0] ?? 1;
  const unitCache = new UnitLruCache<CalismaUnitePaketi>(2);
  const unitInFlight = new Map<number, Promise<CalismaUnitePaketi | null>>();
  window.__coBellek = unitCache;

  const locationStorageKey = `calisma-unite-konum-${uni}-${ders}`;
  const completedStorageKey = `calisma-unite-tamam-${uni}-${ders}`;
  const konumAnahtari = `calisma-konum-${ders}`;

  function readStoredCompleted(): Set<number> {
    try {
      const raw = JSON.parse(localStorage.getItem(completedStorageKey) ?? "[]");
      return Array.isArray(raw) ? new Set(raw.filter((x) => typeof x === "number")) : new Set();
    } catch {
      return new Set();
    }
  }
  const completedUnits = readStoredCompleted();

  function resolveInitialLocation(): {
    unite: number;
    bolum: UnitSectionId;
    openSections: UnitSectionId[];
    topicNo: string | null;
  } {
    const fromHash = parseUnitHash(location.hash, unitNos);
    const params = new URLSearchParams(location.search);
    const requestedTopic = params.get("konu");
    const requestedTab = params.get("sekme");
    const validTab: UnitSectionId | null = isUnitSectionId(requestedTab)
      ? requestedTab
      : requestedTab === "sinav"
        ? "sorular"
        : requestedTab === "akis"
          ? "anlatim"
          : null;
    if (fromHash) {
      return {
        unite: fromHash.unite,
        bolum: validTab ?? fromHash.bolum,
        openSections: [validTab ?? fromHash.bolum],
        topicNo: requestedTopic,
      };
    }
    if (requestedTopic) {
      const matchingUnit =
        manifest.uniteler.find((u) => u.konular.includes(requestedTopic)) ??
        manifest.uniteler.find((u) => requestedTopic.startsWith(`${u.no}.`));
      const targetUnit = matchingUnit?.no ?? firstUnitNo;
      return {
        unite: targetUnit,
        bolum: validTab ?? "anlatim",
        openSections: [validTab ?? "anlatim"],
        topicNo: requestedTopic,
      };
    }
    try {
      const stored = JSON.parse(localStorage.getItem(locationStorageKey) ?? "null") as {
        unite?: number;
        bolum?: string;
      } | null;
      if (stored && typeof stored.unite === "number" && unitNos.includes(stored.unite)) {
        const bolum: UnitSectionId = validTab ?? (isUnitSectionId(stored.bolum) ? stored.bolum : "anlatim");
        return {
          unite: stored.unite,
          bolum,
          openSections: [bolum],
          topicNo: null,
        };
      }
    } catch {
      /* storage unavailable */
    }
    return {
      unite: firstUnitNo,
      bolum: validTab ?? "anlatim",
      openSections: [validTab ?? "anlatim"],
      topicNo: null,
    };
  }

  const initialLoc = resolveInitialLocation();
  let activeUnitNo = initialLoc.unite;
  let activeSection: UnitSectionId = initialLoc.bolum;
  let openSections: UnitSectionId[] = initialLoc.openSections;
  let activeUnitData: CalismaUnitePaketi | null = null;
  let unitLoading = true;
  let swipeEnabled = false;
  try {
    swipeEnabled = localStorage.getItem(YATAY_ANAHTAR) === "1";
  } catch {
    /* ignore */
  }

  let vurgular: Vurgu[] = vurgulariOku(ders);
  let yildizlar: Yildiz[] = yildizlariOku(uni, ders);
  let kayitliCevaplar = cevaplarOku(dersKodu);
  let motor: ReturnType<typeof kavramMotoru> | null = null;
  let motorUnite = -1;
  function getMotor(): ReturnType<typeof kavramMotoru> {
    const currentUnit = activeUnitData?.unite ?? -1;
    if (!motor || motorUnite !== currentUnit) {
      motor = kavramMotoru(activeUnitData?.kavramlar ?? []);
      motorUnite = currentUnit;
    }
    return motor;
  }
  let konuHaritasi = new Map<string, { k: CalismaKonu; i: number }>();

  let videolar: CalismaMedyasi[] = [];
  let vi = 0;
  let video: CalismaMedyasi | null = null;
  let satirlar: CalismaSatiri[] = [];
  let etkinKonu: (string | null)[] = [];
  let simdiSatir = -1;
  let simdiKonu: string | null = null;
  let secKonu: string | null = initialLoc.topicNo;
  let okuyan = "";
  let okuma: TopicReader | null = null;
  let okumaCubuguKaldir: (() => void) | null = null;
  /** Bottom edge of the sticky header block: the reading follows only below it. */
  const okumaUstPay = (): number => document.querySelector<HTMLElement>(".co-ust-yapiskan")?.getBoundingClientRect().bottom ?? 0;
  /** Height at the bottom covered by the reading bar and the floating video. */
  const okumaAltPay = (): number => {
    let kapali = 0;
    for (const e of [document.getElementById("okuma-cubugu"), document.getElementById("co-video-kab")]) {
      if (!e || e.hidden || getComputedStyle(e).position !== "fixed") continue;
      kapali = Math.max(kapali, innerHeight - e.getBoundingClientRect().top);
    }
    return Math.max(0, kapali);
  };
  /** Video and read-aloud never talk over each other: the video starting pauses the reading (it keeps its place). */
  const videoBasladi = (): void => {
    if (okuma?.view.state === "reading") okuma.duraklat();
  };
  let oynatici: YTOynatici | null = null;
  let ytOynatici: YTOynatici | null = null;
  let sesOynatici: YTOynatici | null = null;
  let sonOynaticiSn = 0;
  let sonKonumKayit = 0;

  const videoCapa = document.getElementById("co-video-capa");
  const videoYerTutucu = document.getElementById("co-video-yer-tutucu");
  const videoKab = $("co-video-kab");
  const kucukCubuk = document.getElementById("co-kucuk-cubuk");
  const kucukBaslik = document.getElementById("co-kucuk-baslik");
  const kucukBuyut = document.getElementById("co-kucuk-buyut");
  const kucukKapat = document.getElementById("co-kucuk-kapat");
  const miniVideoDugme = document.getElementById("co-mini-video-dugme");
  const miniVideoEtiket = document.getElementById("co-mini-video-etiket");
  const kucultDugme = document.getElementById("co-kucult");

  let reactRoot: Root | null = null;
  let unitViewHandle: StudyRoomUnitHandle | null = null;

  // ---------- BÖPEP LessonReader adapted floating video dock ----------
  let autoFloating = false;
  let manualFloating = false;
  let floatingDismissed = false;
  let sonNormalYukseklik = 220;

  try {
    manualFloating = localStorage.getItem(KUCUK_ANAHTAR) === "1";
  } catch {
    /* ignore */
  }

  function medyaVarMi(): boolean {
    return (
      (activeUnitData ? video !== null : manifest.medyalar.length > 0) &&
      !kok!.classList.contains("co-videosuz") &&
      !kok!.hasAttribute("data-medyasiz")
    );
  }

  function kucukDurumuUygula(): void {
    const etkin = medyaVarMi();
    const isFloating = etkin && (manualFloating || (autoFloating && !floatingDismissed));
    const wasFloating = videoKab?.dataset.floating === "true";

    if (!wasFloating && videoKab) {
      const h = Math.round(videoKab.getBoundingClientRect().height);
      if (h >= 48) sonNormalYukseklik = h;
    }

    if (videoYerTutucu) {
      videoYerTutucu.hidden = !isFloating;
      if (isFloating) {
        videoYerTutucu.style.height = `${sonNormalYukseklik}px`;
      }
    }

    videoKab.dataset.floating = isFloating ? "true" : "false";
    videoKab.toggleAttribute("data-kucuk", isFloating);

    if (kucukCubuk) {
      kucukCubuk.hidden = !isFloating;
    }
    if (kucukBaslik) {
      kucukBaslik.textContent = video ? `${dersAdi} · ${medyaAdi(video)}` : dersAdi;
    }
    if (kucultDugme) {
      kucultDugme.setAttribute("aria-pressed", String(isFloating));
      kucultDugme.setAttribute(
        "aria-label",
        isFloating ? STUDY_ROOM_STRINGS.miniVideoExpand : "Videoyu küçült",
      );
    }
    if (miniVideoDugme) {
      const ad = isFloating ? STUDY_ROOM_STRINGS.miniVideoExpand : STUDY_ROOM_STRINGS.miniVideoToggle;
      miniVideoDugme.setAttribute("aria-pressed", String(isFloating));
      miniVideoDugme.setAttribute("aria-label", ad);
      miniVideoDugme.setAttribute("title", ad);
    }
    if (miniVideoEtiket) {
      miniVideoEtiket.textContent = isFloating
        ? STUDY_ROOM_STRINGS.miniVideoExpand
        : STUDY_ROOM_STRINGS.miniVideoToggle;
    }
    hizYeriniAyarla(isFloating);
  }

  // No buttons on top of the video at any width (Zeki, 4 Dec 2026): they took taps meant for the video and sat on
  // YouTube's title in the small player. The speed button lives in the bar above the video, or in the small player's bar.
  function hizYeriniAyarla(isFloating = videoKab.dataset.floating === "true"): void {
    const hiz = document.getElementById("co-yt-hiz");
    if (!hiz) return;
    const hedef = isFloating
      ? document.querySelector<HTMLElement>("#co-kucuk-cubuk .co-kucuk-eylemler")
      : document.getElementById("co-medya-ust");
    if (!hedef || hiz.parentElement === hedef) return;
    hedef.prepend(hiz);
  }
  hizYeriniAyarla();

  function handleExpandFloating(): void {
    const wasAutoFloating = autoFloating;
    manualFloating = false;
    autoFloating = false;
    floatingDismissed = false;
    try {
      localStorage.setItem(KUCUK_ANAHTAR, "0");
    } catch {
      /* ignore */
    }
    kucukDurumuUygula();
    if (wasAutoFloating && videoCapa) {
      videoCapa.scrollIntoView({
        behavior: azaltilmis() ? "auto" : "smooth",
        block: "start",
      });
    }
  }

  function handleCloseFloating(): void {
    manualFloating = false;
    autoFloating = false;
    floatingDismissed = true;
    try {
      localStorage.setItem(KUCUK_ANAHTAR, "0");
    } catch {
      /* ignore */
    }
    try {
      sesEl()?.pause();
      ytOynatici?.pauseVideo?.();
    } catch {
      /* ignore */
    }
    kucukDurumuUygula();
  }

  function handleToggleManualFloating(): void {
    const currentlyFloating =
      medyaVarMi() && (manualFloating || (autoFloating && !floatingDismissed));
    if (currentlyFloating) {
      handleExpandFloating();
      return;
    }
    manualFloating = true;
    floatingDismissed = false;
    try {
      localStorage.setItem(KUCUK_ANAHTAR, "1");
    } catch {
      /* ignore */
    }
    kucukDurumuUygula();
  }

  // Self-check boxes of open-ended questions: ticks stay in this browser only (localStorage), never sent anywhere.
  const kontrolAnahtar = `calisma-kontrol-${uni}-${ders}`;
  const kontrolOku = (): Record<string, boolean> => {
    try {
      return JSON.parse(localStorage.getItem(kontrolAnahtar) ?? "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  };
  const kontrolGeriYukle = (): void => {
    const kayit = kontrolOku();
    document.querySelectorAll<HTMLInputElement>("input[data-kontrol]:not([data-hazir])").forEach((kutu) => {
      kutu.checked = kayit[kutu.dataset.kontrol ?? ""] === true;
      kutu.dataset.hazir = "1";
    });
  };
  document.addEventListener("change", (e) => {
    const kutu = (e.target as HTMLElement | null)?.closest<HTMLInputElement>("input[data-kontrol]");
    if (!kutu) return;
    const kayit = kontrolOku();
    if (kutu.checked) kayit[kutu.dataset.kontrol ?? ""] = true;
    else delete kayit[kutu.dataset.kontrol ?? ""];
    try {
      localStorage.setItem(kontrolAnahtar, JSON.stringify(kayit));
    } catch {
      /* storage full or blocked: the tick still works for this visit */
    }
  });
  let kontrolBekliyor = false;
  new MutationObserver(() => {
    if (kontrolBekliyor) return;
    kontrolBekliyor = true;
    requestAnimationFrame(() => {
      kontrolBekliyor = false;
      kontrolGeriYukle();
    });
  }).observe(document.body, { childList: true, subtree: true });
  kontrolGeriYukle();

  kucukBuyut?.addEventListener("click", handleExpandFloating);
  kucukKapat?.addEventListener("click", handleCloseFloating);
  miniVideoDugme?.addEventListener("click", handleToggleManualFloating);
  kucultDugme?.addEventListener("click", handleToggleManualFloating);

  // IntersectionObserver from BÖPEP LessonReader.tsx (threshold: 0.15):
  // Scrolling past the top video anchor docks the video to the bottom-right corner on both phone and desktop.
  if (videoCapa && "IntersectionObserver" in window) {
    const videoObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (!medyaVarMi()) {
          autoFloating = false;
          kucukDurumuUygula();
          return;
        }
        if (entry.isIntersecting) {
          autoFloating = false;
          floatingDismissed = false;
        } else {
          autoFloating = true;
        }
        kucukDurumuUygula();
      },
      { threshold: 0.15 },
    );
    videoObserver.observe(videoCapa);
  }

  function syncMemoryDataset(): void {
    kok!.dataset.bellekUniteler = unitCache.keys().join(",");
  }

  function saveLocationState(uniteNo: number, bolum: UnitSectionId, pushHistory: boolean): void {
    try {
      localStorage.setItem(locationStorageKey, JSON.stringify({ unite: uniteNo, bolum }));
    } catch {
      /* ignore */
    }
    const targetHash = formatUnitHash(uniteNo, bolum);
    if (location.hash !== targetHash) {
      const url = new URL(location.href);
      url.hash = targetHash;
      if (pushHistory) {
        history.pushState({ unite: uniteNo, bolum }, "", url);
      } else {
        history.replaceState({ unite: uniteNo, bolum }, "", url);
      }
    }
  }

  async function fetchUnitPackage(uniteNo: number): Promise<CalismaUnitePaketi | null> {
    const cached = unitCache.get(uniteNo);
    if (cached) {
      syncMemoryDataset();
      return cached;
    }
    const existing = unitInFlight.get(uniteNo);
    if (existing) return existing;

    const unitMeta = manifest.uniteler.find((u) => u.no === uniteNo);
    if (!unitMeta) return null;

    const req = (async (): Promise<CalismaUnitePaketi | null> => {
      try {
        const res = await fetch(unitMeta.adres);
        if (!res.ok) return null;
        const parsed = unitePaketiHazirla(await res.json());
        unitCache.set(uniteNo, parsed);
        syncMemoryDataset();
        return parsed;
      } catch {
        return null;
      } finally {
        unitInFlight.delete(uniteNo);
      }
    })();

    unitInFlight.set(uniteNo, req);
    return req;
  }

  function scheduleNextUnitPrefetch(currentUnit: number): void {
    if (!canPrefetchNextUnit()) return;
    const idx = manifest.uniteler.findIndex((u) => u.no === currentUnit);
    const nextMeta = idx >= 0 ? manifest.uniteler[idx + 1] : undefined;
    if (!nextMeta || unitCache.has(nextMeta.no)) return;
    const schedule =
      "requestIdleCallback" in window
        ? (fn: () => void) => window.requestIdleCallback(fn, { timeout: 2500 })
        : (fn: () => void) => window.setTimeout(fn, 1200);
    schedule(() => {
      if (!canPrefetchNextUnit() || unitCache.has(nextMeta.no)) return;
      void fetchUnitPackage(nextMeta.no);
      if (activeUnitData && activeUnitData.unite === currentUnit) {
        unitCache.get(currentUnit);
        syncMemoryDataset();
      }
    });
  }

  function etkinHesapla(): void {
    let son: string | null = null;
    etkinKonu = satirlar.map((s) => (s.konu ? (son = s.konu) : son));
  }

  const satirHedefi = (i: number): string => (vi === 0 || !video ? `s${i}` : `s${video.id}:${i}`);

  function applyUnitPackageState(pkg: CalismaUnitePaketi): void {
    activeUnitData = pkg;
    motor = null;
    motorUnite = -1;
    konuHaritasi = new Map(pkg.konular.map((k, i) => [k.no, { k, i }]));
    videolar = pkg.medyalar.length
      ? pkg.medyalar
      : manifest.medyalar.filter((m) => !m.acikUnite && medyaUniteyiKapsar(m, pkg.unite)).map((m) => ({ ...m, satirlar: [] }));
    const currentMediaId = video?.id;
    const foundIdx = currentMediaId ? videolar.findIndex((v) => v.id === currentMediaId) : 0;
    vi = Math.max(0, foundIdx);
    video = videolar[vi] ?? null;
    satirlar = video?.satirlar ?? pkg.dokum ?? [];
    etkinHesapla();
    simdiSatir = -1;
    if (!secKonu || !konuHaritasi.has(secKonu)) {
      secKonu = pkg.konular[0]?.no ?? null;
    }
    videoSecCiz();
    if (video) {
      medyaAktifEt(video);
    } else {
      sesEl()?.pause();
      ytOynatici?.pauseVideo?.();
      medyaGoster(null);
    }
    kucukDurumuUygula();
  }

  function computeUnitProgress(): Record<number, UnitProgressInfo> {
    const allAnswers = kayitliCevaplar;
    const result: Record<number, UnitProgressInfo> = {};
    for (const u of manifest.uniteler) {
      const mem = unitCache.has(u.no) ? unitCache.values().find((p) => p.unite === u.no) : undefined;
      if (mem) {
        const total = mem.sorular.length;
        const solved = mem.sorular.filter((q) => Boolean(allAnswers[q.id])).length;
        const completed = (total > 0 && solved >= total) || completedUnits.has(u.no);
        result[u.no] = { solved, total, completed };
      } else {
        const total = u.soruSayisi;
        const completed = completedUnits.has(u.no);
        result[u.no] = { solved: completed ? total : 0, total, completed };
      }
    }
    return result;
  }

  // ---------- User highlights & responsive table wrappers ----------
  function vurguUygula(koku: HTMLElement, v: Vurgu): boolean {
    if (koku.querySelector(`mark[data-vid="${CSS.escape(v.id)}"]`)) return true;
    const bulunan = demirBul(koku.textContent ?? "", v);
    if (!bulunan) return false;
    const parcalar: [Text, number, number][] = [];
    let konum = 0;
    const yurume = document.createTreeWalker(koku, NodeFilter.SHOW_TEXT);
    for (let n = yurume.nextNode(); n; n = yurume.nextNode()) {
      const t = n as Text;
      const s = Math.max(bulunan[0], konum);
      const e = Math.min(bulunan[1], konum + t.data.length);
      if (s < e) parcalar.push([t, s - konum, e - konum]);
      konum += t.data.length;
    }
    for (const [t, s, e] of parcalar) {
      const r = document.createRange();
      r.setStart(t, s);
      r.setEnd(t, e);
      const m = document.createElement("mark");
      m.className = "co-vurgu";
      m.dataset.vid = v.id;
      if (v.not) m.title = v.not;
      try {
        r.surroundContents(m);
      } catch {
        /* ignore cross-boundary range */
      }
    }
    return true;
  }

  function vurgulariUygula(koku: HTMLElement): void {
    const hedef = koku.dataset.hedef;
    for (const v of vurgular) if (v.hedef === hedef) vurguUygula(koku, v);
  }

  function vurguKaldir(id: string): void {
    document.querySelectorAll(`mark[data-vid="${CSS.escape(id)}"]`).forEach((m) => {
      const ebeveyn = m.parentNode;
      m.replaceWith(...Array.from(m.childNodes));
      ebeveyn?.normalize();
    });
  }

  function tablolariSar(kapsayici: HTMLElement): void {
    kapsayici.querySelectorAll<HTMLTableElement>("table").forEach((tbl) => {
      if (tbl.parentElement?.classList.contains("co-tablo-sar")) return;
      const sar = document.createElement("div");
      sar.className = "co-tablo-sar";
      tbl.before(sar);
      sar.append(tbl);
    });
  }

  function handleTopicsRendered(container: HTMLElement): void {
    container.querySelectorAll<HTMLElement>(".co-ak-metin").forEach((el) => {
      vurgulariUygula(el);
      tablolariSar(el);
    });
  }

  function handleTranscriptRendered(container: HTMLElement): void {
    container.querySelectorAll<HTMLElement>(".co-satir-metin").forEach((el) => {
      vurgulariUygula(el);
    });
  }

  function renderReactTree(): void {
    reactRoot ??= createRoot(uniteKokEl!);
    const answers = kayitliCevaplar;
    const starredSet = new Set(yildizlar.map(yildizKimligi));
    const unitProgress = computeUnitProgress();

    reactRoot.render(
      createElement(CalismaOdasiUnite, {
        handleRef: (h) => {
          unitViewHandle = h;
        },
        manifest,
        activeUnitNo,
        unitData: activeUnitData,
        loading: unitLoading,
        openSections,
        activeSection,
        playingLineIndex: simdiSatir,
        activeTopicNo: secKonu ?? simdiKonu,
        readingTopicNo: okuma?.calisiyor ? okuyan : null,
        speechSupported: speechSupported(),
        activeMedia: video,
        answers,
        starredSet,
        starredItems: yildizlar,
        highlights: vurgular,
        unitProgress,
        swipeEnabled,
        workbookUrl: kitapIndir || undefined,
        workbookTitle: kitapBaslik || undefined,
        lineTargetKey: satirHedefi,
        matchConceptIndices: (text: string) => getMotor().eslestir(text).map((m) => m.kavram),
        onToggleSwipe: () => {
          swipeEnabled = !swipeEnabled;
          try {
            localStorage.setItem(YATAY_ANAHTAR, swipeEnabled ? "1" : "0");
          } catch {
            /* ignore */
          }
          renderReactTree();
        },
        onSelectUnit: (unitNo, targetSection, targetTopicNo) => {
          void switchUnit(unitNo, targetSection ?? activeSection, true, targetTopicNo);
        },
        onOpenSectionsChange: (nextSections, focusedSection) => {
          openSections = nextSections;
          if (focusedSection) {
            activeSection = focusedSection;
          } else if (nextSections.length > 0 && !nextSections.includes(activeSection)) {
            activeSection = nextSections[0];
          }
          saveLocationState(activeUnitNo, activeSection, false);
          renderReactTree();
        },
        onAnswerQuestion: (q, optionKey) => {
          if (!/^[A-E]$/.test(optionKey)) return;
          const currentAnswers = kayitliCevaplar;
          if (currentAnswers[q.id]) return;
          const entry = {
            secim: optionKey as "A" | "B" | "C" | "D" | "E",
            dogru: optionKey === q.answer,
            zaman: Date.now(),
          };
          const updated = { ...currentAnswers, [q.id]: entry };
          kayitliCevaplar = updated;
          cevaplarYaz(dersKodu, updated);
          if (
            activeUnitData &&
            activeUnitData.sorular.length > 0 &&
            activeUnitData.sorular.every((sq) => Boolean(updated[sq.id]))
          ) {
            completedUnits.add(activeUnitNo);
            try {
              localStorage.setItem(completedStorageKey, JSON.stringify([...completedUnits]));
            } catch {
              /* ignore */
            }
          }
          renderReactTree();
        },
        onTopicsRendered: handleTopicsRendered,
        onTranscriptRendered: handleTranscriptRendered,
      }),
    );
  }

  /** Opens the tab that holds a highlight (transcript or topic text), scrolls to the mark itself and flashes it. */
  async function vurguyaGit(v: Vurgu): Promise<void> {
    katmanSifirla(balon);
    const dokumda = v.hedef.startsWith("s");
    const ozette = v.hedef.startsWith("z");
    const konu = v.konu ?? undefined;
    const hedefUnite = (konu && manifest.uniteler.find((u) => u.konular.includes(konu))?.no) || activeUnitNo;
    const bolum = dokumda ? "dokum" : ozette ? "ozet" : "anlatim";
    await switchUnit(hedefUnite, bolum, hedefUnite !== activeUnitNo, bolum === "anlatim" ? konu : undefined);
    const isaret = (): HTMLElement | null => {
      const m = document.querySelector<HTMLElement>(`mark[data-vid="${CSS.escape(v.id)}"]`);
      return m?.offsetParent ? m : null;
    };
    const gorunurde = (el: HTMLElement): boolean => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    };
    for (let n = 0; n < 30 && !isaret(); n++) await new Promise((r) => window.setTimeout(r, 100));
    const satir = dokumda ? document.getElementById(`co-s-${v.hedef.split(":").pop()?.replace(/^s/, "")}`) : null;
    const hedef = isaret() ?? satir;
    if (!hedef) return;
    // instant jumps, repeated until the tab switch has stopped resizing the page
    for (let n = 0; n < 6; n++) {
      hedef.scrollIntoView({ block: "center", behavior: "auto" });
      await new Promise((r) => window.setTimeout(r, 120));
      if (gorunurde(hedef) && n > 0) break;
    }
    if (hedef.tagName === "MARK") {
      hedef.classList.add("co-vurgu-parla");
      window.setTimeout(() => hedef.classList.remove("co-vurgu-parla"), 1600);
    }
  }

  async function switchUnit(
    targetUnitNo: number,
    targetSection: UnitSectionId = activeSection,
    pushHistory = true,
    targetTopicNo?: string,
  ): Promise<void> {
    if (!unitNos.includes(targetUnitNo)) return;
    const unitChanged = targetUnitNo !== activeUnitNo;
    activeUnitNo = targetUnitNo;
    activeSection = targetSection;
    openSections = [targetSection];
    if (targetTopicNo) {
      secKonu = targetTopicNo;
    } else if (unitChanged) {
      secKonu = null;
    }

    saveLocationState(activeUnitNo, activeSection, pushHistory && unitChanged);

    const cached = unitCache.get(targetUnitNo);
    if (cached) {
      unitLoading = false;
      applyUnitPackageState(cached);
      syncMemoryDataset();
      renderReactTree();
      scheduleNextUnitPrefetch(targetUnitNo);
    } else {
      unitLoading = true;
      const loadingTimer = window.setTimeout(() => {
        if (unitLoading && activeUnitNo === targetUnitNo) {
          activeUnitData = null;
          renderReactTree();
        }
      }, 150);
      const loaded = await fetchUnitPackage(targetUnitNo);
      window.clearTimeout(loadingTimer);
      if (activeUnitNo !== targetUnitNo) return;
      unitLoading = false;
      if (loaded) {
        applyUnitPackageState(loaded);
      } else {
        activeUnitData = null;
      }
      renderReactTree();
      scheduleNextUnitPrefetch(targetUnitNo);
    }

    if (targetTopicNo) {
      requestAnimationFrame(() => {
        document.getElementById(`ak-${targetTopicNo}`)?.scrollIntoView({
          block: "start",
          behavior: azaltilmis() ? "auto" : "smooth",
        });
      });
    } else if (unitChanged) {
      scrollTo({ top: 0, behavior: "auto" });
    }
  }

  addEventListener("popstate", () => {
    const parsed = parseUnitHash(location.hash, unitNos);
    if (parsed) {
      void switchUnit(parsed.unite, parsed.bolum, false);
    }
  });
  addEventListener("hashchange", () => {
    const parsed = parseUnitHash(location.hash, unitNos);
    if (parsed && (parsed.unite !== activeUnitNo || parsed.bolum !== activeSection)) {
      void switchUnit(parsed.unite, parsed.bolum, false);
    }
  });

  // ---------- Media (YouTube & Audio) ----------
  function bildirim(failure: MediaFailure | null): void {
    const el = document.getElementById("co-bildirim");
    const message = document.getElementById("co-bildirim-metin");
    const link = document.querySelector<HTMLAnchorElement>("#co-bildirim-youtube");
    if (!el || !message || !link) return;
    el.hidden = failure === null;
    if (failure === null) { link.hidden = true; link.removeAttribute("href"); return; }
    const notice = mediaFailureNotice(failure, navigator.onLine !== false, video?.tur === "youtube" ? video.kaynak : undefined);
    message.textContent = notice.message;
    link.hidden = !notice.youtubeUrl;
    if (notice.youtubeUrl) link.href = notice.youtubeUrl;
    else link.removeAttribute("href");
  }

  const kayitliHiz = (): number => {
    try {
      const h = Number(localStorage.getItem(HIZ_ANAHTARI));
      return SES_HIZLARI.includes(h) ? h : 1;
    } catch {
      return 1;
    }
  };

  function ytHizUygula(hiz: number): void {
    try {
      ytOynatici?.setPlaybackRate?.(hiz);
    } catch {
      /* not ready */
    }
    const d = document.getElementById("co-yt-hiz");
    if (d) {
      d.textContent = `${hiz}×`;
      d.setAttribute("aria-label", `Oynatma hızı ${hiz}, değiştir`);
    }
  }

  let dugmeSure = 0;
  function dugmeleriGoster(): void {
    videoKab.setAttribute("data-goster", "");
    clearTimeout(dugmeSure);
    dugmeSure = window.setTimeout(() => videoKab.removeAttribute("data-goster"), 2500);
  }
  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      const r = document.getElementById("co-oynatici-kap")?.getBoundingClientRect();
      if (!r || !r.width) return;
      const pay = 24;
      if (
        e.clientX >= r.left - pay &&
        e.clientX <= r.right + pay &&
        e.clientY >= r.top - pay &&
        e.clientY <= r.bottom + pay
      ) {
        dugmeleriGoster();
      }
    },
    { passive: true },
  );

  function ytKur(): void {
    if (ytOynatici || !video || video.tur !== "youtube" || !document.getElementById("co-oynatici")) return;
    if (navigator.onLine === false) bildirim("video");
    const olustur = (): void => {
      if (!window.YT?.Player || ytOynatici) return;
      const playerVars: Record<string, number | string> = {
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
      };
      if (location.origin.startsWith("http")) {
        playerVars.origin = location.origin;
      }
      ytOynatici = new window.YT.Player("co-oynatici", {
        videoId: video?.tur === "youtube" ? video.kaynak : "",
        playerVars,
        events: {
          onReady: () => {
            if (video?.tur === "youtube") bildirim(null);
            ytHizUygula(kayitliHiz());
          },
          onError: () => { if (video?.tur === "youtube") bildirim("video"); },
          onStateChange: (e) => {
            if (e.data === 1) { if (video?.tur === "youtube") bildirim(null); videoBasladi(); }
            videoKab.toggleAttribute("data-oynuyor", e.data === 1 || e.data === 3);
            dugmeleriGoster();
          },
        },
      });
      if (video?.tur === "youtube") oynatici = ytOynatici;
    };
    if (window.YT?.Player) olustur();
    else {
      const onceki = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        onceki?.();
        olustur();
      };
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const sc = document.createElement("script");
        sc.src = "https://www.youtube.com/iframe_api";
        sc.async = true;
        sc.onerror = () => { if (video?.tur === "youtube") bildirim("video"); };
        document.head.append(sc);
      }
    }
  }

  const sesEl = (): HTMLAudioElement | null => document.querySelector<HTMLAudioElement>("#co-ses audio");

  function dalgaCubuklari(m: CalismaMedyasi): number[] {
    const N = 120;
    if (m.dalga?.length) return m.dalga;
    const sure = m.sure ?? m.satirlar[m.satirlar.length - 1]?.bit ?? 1;
    const kutu = new Array<number>(N).fill(0);
    for (const s of m.satirlar) {
      const sn = Math.max(0.5, s.bit - s.bas);
      const yog = s.m.length / sn;
      const a = Math.floor((s.bas / sure) * N);
      const z = Math.min(N - 1, Math.floor((s.bit / sure) * N));
      for (let i = a; i <= z; i++) kutu[i] = Math.max(kutu[i], yog);
    }
    const en = Math.max(...kutu, 1);
    return kutu.map((x) => Math.max(0.12, x / en));
  }

  function sesZamaniYaz(): void {
    const el = sesEl();
    if (!el || video?.tur !== "ses") return;
    const sure = video.sure ?? (Number.isFinite(el.duration) ? el.duration : 0);
    const t = sesOynatici?.getCurrentTime() ?? el.currentTime;
    const zEl = document.getElementById("co-ses-zaman");
    if (zEl) zEl.textContent = `${saatYaz(t)} / ${saatYaz(sure)}`;
    const oran = sure ? Math.min(1, t / sure) : 0;
    const doluEl = document.getElementById("co-dalga-dolu");
    if (doluEl) doluEl.style.clipPath = `inset(0 ${(100 - oran * 100).toFixed(2)}% 0 0)`;
    const d = document.getElementById("co-dalga");
    if (d) {
      d.setAttribute("aria-valuemax", String(Math.round(sure)));
      d.setAttribute("aria-valuenow", String(Math.round(t)));
      d.setAttribute("aria-valuetext", `${saatYaz(t)} / ${saatYaz(sure)}`);
    }
    const oyn = document.querySelector<HTMLElement>('[data-ses="oynat"]');
    if (oyn) {
      const calar = !el.paused;
      oyn.innerHTML = ikon(calar ? "Pause" : "Play");
      oyn.setAttribute("aria-label", calar ? "Duraklat" : "Oynat");
    }
  }

  function sesKur(): void {
    const kap = document.getElementById("co-ses");
    if (!kap || sesOynatici) return;
    kap.innerHTML =
      `<audio preload="none" playsinline></audio>` +
      `<div class="co-ses-satir"><button type="button" class="co-ses-oynat" data-ses="oynat" aria-label="Oynat">${ikon("Play")}</button>` +
      `<div class="co-ses-orta"><div class="co-ses-bilgi"><strong id="co-ses-baslik"></strong><span id="co-ses-zaman" class="co-ses-zaman">0:00 / 0:00</span></div>` +
      `<div class="co-dalga" id="co-dalga" role="slider" tabindex="0" aria-label="Ses konumu" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><div class="co-dalga-cubuklar" id="co-dalga-bos"></div><div class="co-dalga-cubuklar co-dalga-dolu" id="co-dalga-dolu"></div></div></div>` +
      `<div class="co-ses-kontrol"><button type="button" class="co-ses-dugme" data-ses="geri" aria-label="15 saniye geri" title="15 saniye geri">${ikon("RotateCcw")}</button><button type="button" class="co-ses-dugme" data-ses="ileri" aria-label="15 saniye ileri" title="15 saniye ileri">${ikon("RotateCw")}</button><button type="button" class="co-ses-hiz" data-ses="hiz" aria-label="Oynatma hızı">1×</button></div></div>`;
    const el = sesEl()!;
    let bekleyen: number | null = null;
    el.addEventListener("loadedmetadata", () => {
      if (bekleyen !== null) {
        el.currentTime = bekleyen;
        bekleyen = null;
      }
      sesZamaniYaz();
    });
    for (const ad of ["timeupdate", "play", "pause", "ended", "seeked"]) el.addEventListener(ad, sesZamaniYaz);
    el.addEventListener("play", videoBasladi);
    const hizUygula = (): void => {
      const hiz = kayitliHiz();
      el.defaultPlaybackRate = hiz;
      el.playbackRate = hiz;
      const d = document.querySelector<HTMLElement>('[data-ses="hiz"]');
      if (d) d.textContent = `${hiz}×`;
    };
    hizUygula();
    el.addEventListener("loadedmetadata", hizUygula);
    el.addEventListener("error", () => { if (video?.tur === "ses") bildirim("audio"); });
    el.addEventListener("loadeddata", () => { if (video?.tur === "ses") bildirim(null); });
    sesOynatici = {
      getCurrentTime: () => bekleyen ?? el.currentTime,
      seekTo: (sn) => {
        if (el.readyState >= 1) el.currentTime = sn;
        else bekleyen = sn;
        sesZamaniYaz();
      },
      playVideo: () => void el.play().catch(() => undefined),
      pauseVideo: () => el.pause(),
      loadVideoById: (kaynak) => {
        bekleyen = null;
        if (el.getAttribute("src") !== kaynak) {
          el.setAttribute("src", kaynak);
        }
      },
    };
    const dalga = document.getElementById("co-dalga");
    if (dalga) {
      const konumdan = (e: PointerEvent): void => {
        const r = dalga.getBoundingClientRect();
        const sure = video?.sure ?? el.duration;
        if (!Number.isFinite(sure) || sure <= 0) return;
        const oran = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        sesOynatici?.seekTo(oran * sure, true);
        guncelle(oran * sure);
      };
      let surukle = false;
      dalga.addEventListener("pointerdown", (e) => {
        surukle = true;
        dalga.setPointerCapture(e.pointerId);
        konumdan(e);
      });
      dalga.addEventListener("pointermove", (e) => surukle && konumdan(e));
      dalga.addEventListener("pointerup", () => (surukle = false));
    }
  }

  function sesAc(m: CalismaMedyasi): void {
    sesKur();
    const el = sesEl();
    if (!el || !sesOynatici) return;
    if (el.getAttribute("src") !== m.kaynak) sesOynatici.loadVideoById?.(m.kaynak);
    const bEl = document.getElementById("co-ses-baslik");
    if (bEl) bEl.textContent = m.baslik.trim() || medyaAdi(m);
    const bars = dalgaCubuklari(m)
      .map((x) => `<i style="height:${Math.round(x * 100)}%"></i>`)
      .join("");
    const bosEl = document.getElementById("co-dalga-bos");
    const doluEl = document.getElementById("co-dalga-dolu");
    if (bosEl) bosEl.innerHTML = bars;
    if (doluEl) doluEl.innerHTML = bars;
    sesZamaniYaz();
  }

  function medyaGoster(m: CalismaMedyasi | null): void {
    const yt = m?.tur === "youtube";
    document.getElementById("co-oynatici-kap")?.toggleAttribute("hidden", !yt);
    document.getElementById("co-ses")?.toggleAttribute("hidden", m?.tur !== "ses");
    videoKab.dataset.ortam = m?.tur ?? "";
  }

  function medyaAktifEt(m: CalismaMedyasi): void {
    bildirim(m.tur === "youtube" && navigator.onLine === false ? "video" : null);
    medyaGoster(m);
    if (m.tur === "youtube") {
      try {
        sesEl()?.pause();
      } catch {
        /* ignore */
      }
      if (ytOynatici) {
        oynatici = ytOynatici;
        try {
          (ytOynatici.cueVideoById ?? ytOynatici.loadVideoById)?.call(ytOynatici, m.kaynak);
        } catch {
          /* ignore */
        }
      } else ytKur();
    } else {
      try {
        ytOynatici?.pauseVideo?.();
      } catch {
        /* ignore */
      }
      sesAc(m);
      oynatici = sesOynatici;
    }
  }

  function videoSecCiz(): void {
    const kab = document.getElementById("co-video-sec");
    if (!kab) return;
    kab.hidden = videolar.length < 2;
    if (kab.hidden) return;
    kab.innerHTML = videolar
      .map((v) => {
        const etkin = v.id === video?.id;
        const ad = v.baslik.trim() || medyaAdi(v);
        return `<button type="button" data-video-sec="${escape(v.id)}" aria-pressed="${etkin}" title="${escape(v.baslik)}">${ikon(v.tur === "ses" ? "Headphones" : "Play")}${escape(ad)}</button>`;
      })
      .join("");
  }

  function videoDegistir(kod: string): void {
    const yeni = videolar.findIndex((v) => v.id === kod);
    if (yeni < 0 || yeni === vi) return;
    vi = yeni;
    video = videolar[vi];
    satirlar = video.satirlar;
    etkinHesapla();
    simdiSatir = -1;
    medyaAktifEt(video);
    videoSecCiz();
    kucukDurumuUygula();
    renderReactTree();
  }

  function guncelle(sn: number): void {
    const i = satirBul(satirlar, sn);
    if (i === simdiSatir) return;
    simdiSatir = i;
    const k = i >= 0 ? etkinKonu[i] : null;
    if (k && k !== simdiKonu) {
      simdiKonu = k;
      secKonu = k;
    }
    renderReactTree();
    if (i >= 0 && activeSection === "dokum") {
      unitViewHandle?.scrollToTranscriptLine(i);
    }
  }

  function git(sn: number): void {
    if (kok!.hasAttribute("data-medyasiz")) {
      medyaGizle(false);
    }
    if (floatingDismissed) {
      floatingDismissed = false;
      kucukDurumuUygula();
    }
    if (video && !oynatici) {
      medyaAktifEt(video);
    }
    if (oynatici) {
      try {
        oynatici.seekTo(sn, true);
        oynatici.playVideo();
      } catch {
        /* not ready */
      }
    }
    guncelle(sn);
  }

  function medyaSar(no: string, oynat = false): void {
    if (oynat && kok!.hasAttribute("data-medyasiz")) {
      medyaGizle(false);
    }
    if (floatingDismissed) {
      floatingDismissed = false;
      kucukDurumuUygula();
    }
    const k = konuHaritasi.get(no)?.k;
    if (!k) return;
    secKonu = k.no;
    renderReactTree();
    const kv = video ? (k.video[video.id] ?? video.konuAraliklari?.[k.no]) : undefined;
    const satir = kv ? satirlar[kv.ilk] : undefined;
    if (!satir) return;
    if (video && !oynatici) {
      medyaAktifEt(video);
    }
    try {
      oynatici?.seekTo(satir.bas, true);
      if (oynat) oynatici?.playVideo();
    } catch {
      /* not ready */
    }
    guncelle(satir.bas);
  }

  // ---------- Overlays & Popovers ----------
  const balon = $("co-balon");
  function yerlestir(el: HTMLElement, hedef: DOMRect, genislik: number, yukari = false): void {
    const katman = document.querySelector<HTMLDialogElement>("dialog[open]");
    const ebeveyn: HTMLElement = katman ?? kok!;
    if (el.parentElement !== ebeveyn) ebeveyn.append(el);
    el.hidden = false;
    const sol0 = katman ? katman.getBoundingClientRect().left : 0;
    const ust0 = katman ? katman.getBoundingClientRect().top : 0;
    el.style.position = katman ? "absolute" : "fixed";
    const vw = innerWidth;
    const sol = Math.min(Math.max(8, hedef.left), vw - genislik - 8);
    const yuk = el.offsetHeight;
    let ust = yukari ? hedef.top - yuk - 8 : hedef.bottom + 8;
    if (yukari && ust < 8) ust = hedef.bottom + 8;
    if (ust + yuk > innerHeight - 8) ust = Math.max(8, hedef.top - yuk - 8);
    el.style.left = `${sol - sol0}px`;
    el.style.top = `${ust - ust0}px`;
  }

  function katmanSifirla(el: HTMLElement): void {
    el.hidden = true;
    if (el.parentElement !== kok) kok!.append(el);
  }

  function balonAc(b: HTMLElement): void {
    const k = activeUnitData?.kavramlar[Number(b.dataset.k)];
    if (!k) return;
    const konu = konuHaritasi.get(k.konu)?.k;
    const yildizli = yildizlar.some((y) => yildizKimligi(y) === yildizKimligi(k));
    balon.innerHTML = `<div class="co-balon-ust"><strong>${escape(k.terim)}</strong><button type="button" class="co-yildiz" data-yildiz="${escape(b.dataset.k ?? "")}" aria-pressed="${yildizli}" aria-label="${yildizli ? "Yıldızı kaldır" : "Yıldızla"}" title="${yildizli ? "Yıldızı kaldır" : "Yıldızla"}">${ikon("Star")}</button></div><p>${escape(k.tanim)}</p><button type="button" data-git-konu="${escape(k.konu)}" data-balon-kapat>${ikon("ArrowRight")}${STUDY_ROOM_STRINGS.goToTopic}${konu ? `: ${escape(konu.goster ?? konu.no)}` : ""}</button>`;
    balon.hidden = false;
    yerlestir(balon, b.getBoundingClientRect(), Math.min(320, innerWidth - 24));
  }

  // ---------- Mini test ("Kendini dene") ----------
  const testKatman = $<HTMLDialogElement>("co-test-katman");
  const dogruMu = (
    soru: NonNullable<CalismaKonu["calisma"]>["miniTest"] extends (infer T)[] | undefined ? T : never,
    verilen: string,
  ): boolean => {
    const norm = (s: string): string => tr(s.trim().replace(/[.!?]+$/u, ""));
    let cevap = String(soru.cevap);
    if (soru.tur === "dogruYanlis") {
      const d = (s: string): string => (/^(true|doğru|dogru|evet)$/i.test(s.trim()) ? "doğru" : "yanlış");
      return d(cevap) === d(verilen);
    }
    if (soru.tur === "coktan" && /^[A-Ea-e]$/.test(cevap.trim()) && soru.secenekler) {
      cevap = soru.secenekler["ABCDE".indexOf(cevap.trim().toUpperCase())] ?? cevap;
    }
    return norm(cevap) === norm(verilen);
  };

  function testAc(no: string): void {
    const k = konuHaritasi.get(no)?.k;
    const sorular = k?.calisma?.miniTest ?? [];
    if (!k || !sorular.length) return;
    $("co-test-bilgi").textContent = `${k.goster ?? k.no} ${k.baslik}`;
    $("co-test-govde").innerHTML =
      `<div class="co-sorular">` +
      sorular
        .map((s, i) => {
          const secenekler = s.tur === "dogruYanlis" ? ["Doğru", "Yanlış"] : (s.secenekler ?? []);
          const girdi =
            s.tur === "bosluk"
              ? `<div class="co-bosluk"><input type="text" aria-label="Cevap" autocomplete="off" autocapitalize="off" /><button type="button" class="co-dugme" data-kontrol="${i}">Kontrol et</button></div>`
              : secenekler
                  .map(
                    (o) =>
                      `<button type="button" class="co-secenek" data-cevap="${i}" data-deger="${escape(o)}"><span>${escape(o)}</span></button>`,
                  )
                  .join("");
          return `<section class="co-soru" data-soru="${i}"><p class="co-soru-metin">${escape(s.soru)}</p>${girdi}<div class="co-cikti" aria-live="polite"></div></section>`;
        })
        .join("") +
      `</div>`;
    testKatman.dataset.konu = no;
    if (!testKatman.open) katmanAc("co-test-katman");
  }

  function cevaplaMiniTest(kart: HTMLElement, verilen: string): void {
    const no = testKatman.dataset.konu ?? "";
    const soru = konuHaritasi.get(no)?.k.calisma?.miniTest?.[Number(kart.dataset.soru)];
    if (!soru || kart.dataset.bitti) return;
    kart.dataset.bitti = "1";
    const dogru = dogruMu(soru, verilen);
    kart.querySelectorAll<HTMLButtonElement>(".co-secenek").forEach((b) => {
      b.disabled = true;
      const bu = b.dataset.deger ?? "";
      if (dogruMu(soru, bu)) {
        b.dataset.dogru = "";
        b.insertAdjacentHTML("beforeend", ikon("Check"));
      } else if (bu === verilen) {
        b.dataset.yanlis = "";
        b.insertAdjacentHTML("beforeend", ikon("X"));
      }
    });
    kart
      .querySelectorAll<HTMLElement>(".co-bosluk input, .co-bosluk button")
      .forEach((x) => ((x as HTMLInputElement | HTMLButtonElement).disabled = true));
    const cikti = kart.querySelector<HTMLElement>(".co-cikti")!;
    cikti.innerHTML =
      `<p class="co-sonuc" ${dogru ? "data-dogru" : "data-yanlis"}>${dogru ? STUDY_ROOM_STRINGS.correctAnswer : `${STUDY_ROOM_STRINGS.wrongAnswerPrefix} ${escape(String(soru.cevap))}`}</p>` +
      (soru.dayanak ? `<p class="co-dayanak">${escape(soru.dayanak.replace(/\s*\[\d+\]/g, ""))}</p>` : "");
  }

  async function uniteyiYazdir(u: number, bolum: "anlatim" | "ozet"): Promise<void> {
    const pkg = u === activeUnitNo && activeUnitData ? activeUnitData : await fetchUnitPackage(u);
    if (!pkg) return;
    const dagitim = sorulariKonuyaDagit(
      pkg.sorular,
      pkg.konular.map((k) => k.no),
    );
    document.getElementById("co-baski")?.remove();
    const kap = document.createElement("div");
    kap.id = "co-baski";
    kap.lang = "tr";
    kap.innerHTML = uniteBaskiHtml(u, pkg.baslik, pkg.konular, pkg.kavramlar, dagitim, bolum);
    document.body.append(kap);
    document.documentElement.classList.add("co-baskida");
    const temizle = (): void => {
      document.documentElement.classList.remove("co-baskida");
      kap.remove();
      removeEventListener("afterprint", temizle);
    };
    addEventListener("afterprint", temizle);
    // Print snapshots need the on-screen topic figures decoded first, bounded if a file is unavailable.
    await Promise.race([
      Promise.allSettled([...kap.querySelectorAll("img")].map((img) => img.decode())),
      new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
    ]);
    if (kap.isConnected) print();
  }

  // ---------- Selection toolbar (Vurgula, Not ekle, Kopyala) ----------
  const vurgulaDugme = $("co-arac");
  const notForm = $<HTMLFormElement>("co-arac-not");
  const notGirdi = $<HTMLInputElement>("co-arac-girdi");
  let bekleyen: { koku: HTMLElement; bas: number; son: number } | null = null;
  let secimZamani = 0;
  let notAcik = false;
  const dokunmatik = (): boolean => matchMedia("(pointer: coarse)").matches;

  function aracGizle(): void {
    notAcik = false;
    notForm.hidden = true;
    notGirdi.value = "";
    katmanSifirla(vurgulaDugme);
  }

  function secimiKontrol(): void {
    if (notAcik) return;
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) {
      bekleyen = null;
      aracGizle();
      return;
    }
    const r = s.getRangeAt(0);
    const basEl =
      r.startContainer.nodeType === Node.ELEMENT_NODE
        ? (r.startContainer as HTMLElement)
        : r.startContainer.parentElement;
    const koku = basEl?.closest<HTMLElement>("[data-vurgu-kok]");
    if (!koku) {
      bekleyen = null;
      aracGizle();
      return;
    }
    const once = document.createRange();
    once.setStart(koku, 0);
    once.setEnd(r.startContainer, r.startOffset);
    let bas = once.toString().length;
    let son = bas + r.toString().length;
    const tam = koku.textContent ?? "";
    if (!koku.contains(r.endContainer)) son = tam.length;
    son = Math.min(son, tam.length);
    while (bas < son && /\s/.test(tam[bas])) bas++;
    while (son > bas && /\s/.test(tam[son - 1])) son--;
    if (son - bas < 2) {
      bekleyen = null;
      aracGizle();
      return;
    }
    bekleyen = { koku, bas, son };
    const rects = r.getClientRects();
    const hedef = rects.length ? rects[rects.length - 1] : r.getBoundingClientRect();
    const alt = dokunmatik();
    vurgulaDugme.toggleAttribute("data-alt", alt);
    if (alt) {
      const katman = document.querySelector<HTMLDialogElement>("dialog[open]");
      const ebeveyn: HTMLElement = katman ?? kok!;
      if (vurgulaDugme.parentElement !== ebeveyn) ebeveyn.append(vurgulaDugme);
      vurgulaDugme.hidden = false;
      for (const o of ["left", "top", "position"] as const) vurgulaDugme.style[o] = "";
    } else {
      vurgulaDugme.hidden = false;
      yerlestir(vurgulaDugme, hedef, vurgulaDugme.offsetWidth || 300, true);
    }
  }

  document.addEventListener("selectionchange", () => {
    clearTimeout(secimZamani);
    secimZamani = window.setTimeout(secimiKontrol, 180);
  });

  function vurguOlustur(not?: string): void {
    if (!bekleyen) return;
    const { koku, bas, son: bitis } = bekleyen;
    const tam = koku.textContent ?? "";
    const hedef = koku.dataset.hedef ?? "";
    const v: Vurgu = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      hedef,
      konu: /^[oz]/.test(hedef) ? hedef.slice(1) : secKonu,
      ...demirle(tam, bas, bitis),
      sn: null,
      zaman: Date.now(),
      ...(not ? { not: not.slice(0, 500) } : {}),
    };
    vurgular = [...vurgular, v];
    vurgulariYaz(ders, vurgular);
    getSelection()?.removeAllRanges();
    bekleyen = null;
    aracGizle();
    vurguUygula(koku, v);
    renderReactTree();
  }

  notForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const metin = notGirdi.value.trim();
    notAcik = false;
    vurguOlustur(metin || undefined);
  });

  // ---------- Delegated click & keyboard events ----------
  kok.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const kav = t.closest<HTMLElement>(".co-kavram");
    if (kav) {
      e.stopPropagation();
      if (!balon.hidden && balon.dataset.kaynak === kav.dataset.k) katmanSifirla(balon);
      else {
        balonAc(kav);
        balon.dataset.kaynak = kav.dataset.k ?? "";
      }
      return;
    }

    // A highlight with a note shows its note on tap (Zeki, 4 Dec 2026); not while the reader is selecting text.
    const isaret = t.closest<HTMLElement>("mark.co-vurgu");
    const isaretVurgu = isaret && vurgular.find((v) => v.id === isaret.dataset.vid);
    if (isaret && isaretVurgu?.not && !getSelection()?.toString().trim()) {
      e.stopPropagation();
      if (!balon.hidden && balon.dataset.kaynak === `v:${isaretVurgu.id}`) katmanSifirla(balon);
      else {
        balon.innerHTML = `<div class="co-balon-ust"><strong>Not</strong></div><p>${escape(isaretVurgu.not)}</p><button type="button" data-vurgu-sil="${escape(isaretVurgu.id)}" data-balon-kapat>${ikon("Trash2")}Notu sil</button>`;
        balon.hidden = false;
        balon.dataset.kaynak = `v:${isaretVurgu.id}`;
        yerlestir(balon, isaret.getBoundingClientRect(), Math.min(320, innerWidth - 24));
      }
      return;
    }

    const sesDugme = t.closest<HTMLElement>("[data-ses]");
    if (sesDugme) {
      const el = sesEl();
      if (!el) return;
      const ad = sesDugme.dataset.ses;
      if (ad === "oynat") return void (el.paused ? el.play().catch(() => undefined) : el.pause());
      if (ad === "geri" || ad === "ileri") {
        const hedef = Math.max(0, el.currentTime + (ad === "geri" ? -15 : 15));
        el.currentTime = hedef;
        return guncelle(hedef);
      }
      if (ad === "hiz") {
        const sira = (SES_HIZLARI.indexOf(el.playbackRate) + 1) % SES_HIZLARI.length;
        el.playbackRate = SES_HIZLARI[sira];
        el.defaultPlaybackRate = SES_HIZLARI[sira];
        sesDugme.textContent = `${SES_HIZLARI[sira]}×`;
        try {
          localStorage.setItem(HIZ_ANAHTARI, String(SES_HIZLARI[sira]));
        } catch {
          /* ignore */
        }
      }
      return;
    }

    const akOku = t.closest<HTMLElement>("[data-ak-oku]");
    if (akOku) {
      const no = akOku.dataset.akOku ?? "";
      const govde = document.querySelector<HTMLElement>(`#ak-${CSS.escape(no)} .co-ak-anlatim`);
      if (!govde) return;
      if (okuyan === no && okuma?.calisiyor) {
        okuma.dur();
        renderReactTree();
        return;
      }
      // Paused on this topic: continue from the same sentence instead of starting over
      if (okuyan === no && okuma?.view.state === "paused") {
        okuma.devam();
        return;
      }
      try {
        sesEl()?.pause();
        ytOynatici?.pauseVideo?.();
      } catch {
        /* ignore */
      }
      okuma?.dur(true);
      okuma = new TopicReader(document.scrollingElement as HTMLElement, () => renderReactTree(), okumaUstPay, okumaAltPay);
      okuyan = no;
      okuma.yukle(() => document.querySelector<HTMLElement>(`#ak-${CSS.escape(no)} .co-ak-anlatim`));
      okumaCubuguKaldir?.();
      okumaCubuguKaldir = mountReadingBar(okuma);
      okuma.baslat();
      renderReactTree();
      return;
    }

    const akMedya = t.closest<HTMLElement>("[data-ak-medya]");
    if (akMedya) {
      const kodM = akMedya.dataset.akMedya ?? "";
      const no = akMedya.dataset.no ?? "";
      if (video?.id !== kodM) videoDegistir(kodM);
      medyaSar(no, true);
      return;
    }

    const konuGit = t.closest<HTMLElement>("[data-konu-git]");
    if (konuGit) {
      const no = konuGit.dataset.konuGit ?? "";
      const targetUnit = manifest.uniteler.find((u) => u.konular.includes(no))?.no ?? activeUnitNo;
      void switchUnit(targetUnit, "anlatim", true, no);
      return;
    }

    const akSar = t.closest<HTMLElement>("[data-ak-sar]");
    if (akSar) {
      medyaSar(akSar.dataset.akSar ?? "", false);
      return;
    }

    const akSon = t.closest<HTMLElement>("[data-ak-sonraki]");
    if (akSon) {
      const sira = konuHaritasi.get(akSon.dataset.akSonraki ?? "")?.i ?? -1;
      const sonraki = activeUnitData?.konular[sira + 1];
      if (sonraki) {
        secKonu = sonraki.no;
        renderReactTree();
        document.getElementById(`ak-${sonraki.no}`)?.scrollIntoView({
          block: "start",
          behavior: azaltilmis() ? "auto" : "smooth",
        });
      }
      return;
    }

    const akYaz = t.closest<HTMLElement>("[data-ak-yazdir]");
    if (akYaz) return void uniteyiYazdir(Number(akYaz.dataset.akYazdir), akYaz.dataset.akBolum === "anlatim" ? "anlatim" : "ozet");

    const dene = t.closest<HTMLElement>("[data-dene]");
    if (dene) return testAc(dene.dataset.dene ?? "");

    const vurguGit = t.closest<HTMLElement>("[data-vurgu-git]");
    if (vurguGit) {
      const v = vurgular.find((x) => x.id === vurguGit.dataset.vurguGit);
      if (v) void vurguyaGit(v);
      return;
    }

    const gitKonu = t.closest<HTMLElement>("[data-git-konu]");
    if (gitKonu) {
      const no = gitKonu.dataset.gitKonu ?? "";
      katmanSifirla(balon);
      const targetUnit =
        manifest.uniteler.find((u) => u.konular.includes(no))?.no ?? activeUnitNo;
      void switchUnit(targetUnit, "anlatim", targetUnit !== activeUnitNo, no);
      return;
    }

    const yb = t.closest<HTMLElement>("[data-yildiz]");
    if (yb) {
      const kv = activeUnitData?.kavramlar[Number(yb.dataset.yildiz)];
      if (!kv) return;
      const kim = yildizKimligi(kv);
      const var0 = yildizlar.some((y) => yildizKimligi(y) === kim);
      yildizlar = var0
        ? yildizlar.filter((y) => yildizKimligi(y) !== kim)
        : [...yildizlar, { terim: kv.terim, konu: kv.konu, zaman: Date.now() }];
      yildizlariYaz(uni, ders, yildizlar);
      yb.setAttribute("aria-pressed", String(!var0));
      renderReactTree();
      return;
    }

    const yk = t.closest<HTMLElement>("[data-yildiz-kaldir]");
    if (yk) {
      yildizlar = yildizlar.filter((y) => yildizKimligi(y) !== yk.dataset.yildizKaldir);
      yildizlariYaz(uni, ders, yildizlar);
      renderReactTree();
      return;
    }

    const vs = t.closest<HTMLElement>("[data-vurgu-sil]");
    if (vs) {
      const id = vs.dataset.vurguSil ?? "";
      vurgular = vurgular.filter((v) => v.id !== id);
      vurgulariYaz(ders, vurgular);
      vurguKaldir(id);
      renderReactTree();
      return;
    }

    const sv = t.closest<HTMLElement>("[data-video-sec]");
    if (sv) return videoDegistir(sv.dataset.videoSec ?? "");

    const sg = t.closest<HTMLElement>("[data-soru-git]");
    if (sg) {
      const soruId = sg.dataset.soruGit ?? "";
      const uniteNo = Number(sg.dataset.unite) || activeUnitNo;
      void switchUnit(uniteNo, "sorular", uniteNo !== activeUnitNo).then(() => {
        requestAnimationFrame(() => unitViewHandle?.scrollToQuestion(soruId));
      });
      return;
    }

    const ar = t.closest<HTMLElement>("[data-arac]");
    if (ar) {
      const ad = ar.dataset.arac ?? "";
      if (ad === "vurgula") vurguOlustur();
      else if (ad === "not") {
        if (!bekleyen) return;
        notAcik = true;
        notForm.hidden = false;
        notGirdi.focus({ preventScroll: true });
      } else if (ad === "kopyala") {
        const metin = getSelection()?.toString() ?? "";
        if (metin) void navigator.clipboard?.writeText(metin).catch(() => undefined);
        aracGizle();
      }
      return;
    }

    const secenek = t.closest<HTMLElement>("#co-test-katman .co-secenek");
    if (secenek) {
      return cevaplaMiniTest(
        secenek.closest<HTMLElement>(".co-soru")!,
        secenek.dataset.deger ?? "",
      );
    }
    const kontrol = t.closest<HTMLElement>("#co-test-katman [data-kontrol]");
    if (kontrol) {
      const kart = kontrol.closest<HTMLElement>(".co-soru")!;
      return cevaplaMiniTest(kart, kart.querySelector("input")?.value ?? "");
    }
    const kapat = t.closest<HTMLElement>("[data-kapat]");
    if (kapat) return void kapat.closest("dialog")?.close();

    const dinle = t.closest<HTMLElement>("[data-dinle]");
    if (dinle) {
      katmanSifirla(balon);
      const line = satirlar.find((s) => s.i === Number(dinle.dataset.dinle));
      if (line) git(line.bas);
      return;
    }
    const satir = t.closest<HTMLElement>(".co-satir");
    if (satir && !getSelection()?.toString()) {
      katmanSifirla(balon);
      const line = satirlar.find((s) => s.i === Number(satir.dataset.i));
      if (line) git(line.bas);
    }
  });

  document.addEventListener("pointerdown", (e) => {
    const t = e.target as Element;
    if (!balon.hidden && !t.closest(".co-balon, .co-kavram, mark.co-vurgu")) katmanSifirla(balon);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      katmanSifirla(balon);
      if (!vurgulaDugme.hidden) aracGizle();
    }
  });

  document.getElementById("co-konular-ac")?.addEventListener("click", () => {
    unitViewHandle?.setDrawerOpen(true);
  });

  const gizliAnahtar = "calisma-medya-gizli";
  const medyaGizle = (g: boolean): void => {
    kok.toggleAttribute("data-medyasiz", g);
    const d = document.getElementById("co-medya-gizle");
    d?.setAttribute("aria-pressed", String(g));
    d?.setAttribute(
      "aria-label",
      g ? "Videoyu ve sesi aç" : "Videoyu ve sesi kapat, yalnız metni oku",
    );
    if (g) {
      try {
        sesEl()?.pause();
        ytOynatici?.pauseVideo?.();
      } catch {
        /* ignore */
      }
    }
    try {
      localStorage.setItem(gizliAnahtar, g ? "1" : "0");
    } catch {
      /* ignore */
    }
    kucukDurumuUygula();
  };
  try {
    if (localStorage.getItem(gizliAnahtar) === "1") medyaGizle(true);
  } catch {
    /* ignore */
  }
  document
    .getElementById("co-medya-gizle")
    ?.addEventListener("click", () => medyaGizle(!kok.hasAttribute("data-medyasiz")));

  document.getElementById("co-yt-hiz")?.addEventListener("click", () => {
    const simdiki = kayitliHiz();
    const hiz = SES_HIZLARI[(SES_HIZLARI.indexOf(simdiki) + 1) % SES_HIZLARI.length];
    try {
      localStorage.setItem(HIZ_ANAHTARI, String(hiz));
    } catch {
      /* ignore */
    }
    ytHizUygula(hiz);
  });

  // Playback progress polling when playing + resume position persistence
  setInterval(() => {
    if (!oynatici || document.hidden || !video) return;
    try {
      const sn = oynatici.getCurrentTime();
      if (Number.isFinite(sn) && sn > 5 && Date.now() - sonKonumKayit > 3000) {
        sonKonumKayit = Date.now();
        try {
          localStorage.setItem(
            konumAnahtari,
            JSON.stringify({ id: video.id, t: Math.round(sn), unite: activeUnitNo }),
          );
        } catch {
          /* ignore */
        }
      }
      if (Number.isFinite(sn) && sn !== sonOynaticiSn) {
        sonOynaticiSn = sn;
        guncelle(sn);
      }
    } catch {
      /* ignore */
    }
  }, 350);

  // Document Picture-in-Picture
  const pipDugme = document.getElementById("co-pip-ac");
  const oynaticiKap = document.getElementById("co-oynatici-kap");
  if (pipDugme && oynaticiKap && pipDestekli()) {
    pipDugme.hidden = false;
    pipDugme.addEventListener("click", () => {
      void pipAcKapat({
        genislik: oynaticiKap.getBoundingClientRect().width,
        durum: () => {
          if (video?.tur !== "youtube" || !ytOynatici) return null;
          try {
            return {
              id: video.kaynak,
              sn: ytOynatici.getCurrentTime(),
              caliyor: ytOynatici.getPlayerState?.() === 1,
              hiz: kayitliHiz(),
            };
          } catch {
            return { id: video.kaynak, sn: 0, caliyor: false, hiz: 1 };
          }
        },
        acildi: (vekil) => {
          try {
            ytOynatici?.pauseVideo?.();
          } catch {
            /* ignore */
          }
          oynatici = vekil;
          videoKab.setAttribute("data-pip", "");
          pipDugme.setAttribute("aria-pressed", "true");
        },
        kapandi: (sn, cal) => {
          oynatici = ytOynatici;
          videoKab.removeAttribute("data-pip");
          pipDugme.setAttribute("aria-pressed", "false");
          try {
            ytOynatici?.seekTo(sn, true);
            if (cal) ytOynatici?.playVideo();
          } catch {
            /* ignore */
          }
        },
      }).catch(() => undefined);
    });
  }

  window.coZaman = guncelle;

  // Initial load of the single active unit
  await switchUnit(activeUnitNo, activeSection, false, initialLoc.topicNo ?? undefined);

  // WebMCP agent tools
  if ("modelContext" in document) {
    import("./calisma-ajan")
      .then((m) =>
        m.calismaAraclariniKaydet({
          ders: manifest.ders,
          konular: () =>
            (activeUnitData?.konular ?? []).map((k) => ({
              no: k.no,
              baslik: k.baslik,
              unite: k.unite,
            })),
          konuyaGit: (no) => {
            const targetUnit =
              manifest.uniteler.find((u) => u.konular.includes(no))?.no ?? activeUnitNo;
            void switchUnit(targetUnit, "anlatim", true, no);
            return true;
          },
          zamanaGit: git,
          suAn: () => {
            let sn = 0;
            try {
              sn = oynatici?.getCurrentTime() ?? 0;
            } catch {
              /* ignore */
            }
            const i = satirBul(satirlar, sn);
            return {
              sn,
              konu: i >= 0 ? (etkinKonu[i] ?? null) : null,
              satir: i >= 0 ? (satirlar[i]?.m ?? null) : null,
            };
          },
          dokum: () =>
            satirlar.map((x, i) => ({
              bas: x.bas,
              m: x.m,
              konu: x.konu ?? etkinKonu[i] ?? null,
            })),
        }),
      )
      .catch(() => undefined);
  }
}
