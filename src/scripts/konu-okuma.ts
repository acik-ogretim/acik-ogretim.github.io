// Read-aloud for the topic drawer and the study room: Web Speech API (tr-TR), one sentence per request on the shared
// speech channel (src/lib/speech-channel.ts), the sentence being read is highlighted (CSS Custom Highlight, whole
// block as fallback). The page follows the reading only while the sentence leaves the visible area and only until
// the learner scrolls; "Okunan yere dön" (the bar) resumes following (Zeki, 4 Dec 2026: the page jumped up on
// every sentence). Speed and voice come from the player's own record (quiz-settings: playbackRate, voiceURI): no
// second setting. Volume is kept under `okuma-ses-duzeyi`.
import { depoOku, depoYaz } from "../lib/calisma-durumu";
import { cumleleriBol, okunacakMetin } from "../lib/konu/cumle";
import { SpeechChannel, type SpeakOptions, pageChannel, speechSupported } from "../lib/speech-channel";

type Parca = { blok: HTMLElement; text: string; aralik: () => Range | null };

const BLOK = "p, li, h3, h4, h5, h6, th, td";
const ATLA = ".konu-alinti, .konu-sayfa";
const VARSAYILAN_HIZ = 1.2;

export const RATES = [0.75, 1, 1.25, 1.5, 2] as const;
const VOLUME_KEY = "okuma-ses-duzeyi";

/** The next speed in the cycle after `current` (wraps to the slowest). */
export const nextRate = (current: number): number => RATES.find((r) => r > current + 0.001) ?? RATES[0];

function readVolume(): number {
  const raw = depoOku(VOLUME_KEY);
  const v = Number(raw);
  return raw !== null && Number.isFinite(v) && v >= 0 && v <= 1 ? v : 1;
}

function readSettings(): { hiz: number; ses: string } {
  try {
    const v = JSON.parse(depoOku("quiz-settings") ?? "{}") as { playbackRate?: unknown; voiceURI?: unknown };
    const hiz = typeof v.playbackRate === "number" && v.playbackRate >= 0.5 && v.playbackRate <= 3 ? v.playbackRate : VARSAYILAN_HIZ;
    return { hiz, ses: typeof v.voiceURI === "string" ? v.voiceURI : "" };
  } catch {
    return { hiz: VARSAYILAN_HIZ, ses: "" };
  }
}

/** Stores the speed in the player's own record so the question player and the read-aloud share it. */
function saveRate(rate: number): void {
  let record: Record<string, unknown> = {};
  try {
    record = JSON.parse(depoOku("quiz-settings") ?? "{}") as Record<string, unknown>;
  } catch {
    record = {};
  }
  depoYaz("quiz-settings", JSON.stringify({ ...record, playbackRate: rate }));
}

/** "3, " for an item of a numbered list: the number is drawn by CSS, so it is not in the text the voice reads. */
export function listeNo(blok: HTMLElement, metin: string): string {
  const ol = blok.parentElement;
  if (blok.tagName !== "LI" || ol?.tagName !== "OL" || /^\s*\d/.test(metin)) return "";
  const start = (ol as HTMLOListElement).start || 1;
  const i = [...ol.children].filter((c) => c.tagName === "LI").indexOf(blok);
  return `${start + i}, `;
}

/** Sentences of the rendered topic text, each tied to a live Range for highlighting. */
export function splitSentences(kok: HTMLElement): Parca[] {
  const bloklar = [...kok.querySelectorAll<HTMLElement>(`${BLOK}, .konu-box-ad`)].filter(
    (el) => !el.closest(ATLA) && !el.querySelector(BLOK),
  );
  const result: Parca[] = [];
  for (const blok of bloklar) {
    const dugumler: { node: Text; bas: number }[] = [];
    let total = "";
    const yuru = document.createTreeWalker(blok, NodeFilter.SHOW_TEXT);
    for (let n = yuru.nextNode(); n; n = yuru.nextNode()) {
      dugumler.push({ node: n as Text, bas: total.length });
      total += n.nodeValue ?? "";
    }
    const konumla = (ofset: number, sonda: boolean): [Text, number] | null => {
      for (let i = dugumler.length - 1; i >= 0; i--) {
        const d = dugumler[i];
        const u = d.node.length;
        if (ofset > d.bas || (ofset === d.bas && !sonda) || i === 0) {
          const g = Math.min(Math.max(ofset - d.bas, 0), u);
          if (sonda && g === 0 && i > 0) continue;
          return [d.node, g];
        }
      }
      return null;
    };
    let no = listeNo(blok, total);
    for (const c of cumleleriBol(total)) {
      const text = okunacakMetin(total.slice(c.bas, c.son));
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      result.push({
        blok,
        text: no + text,
        aralik: () => {
          const a = konumla(c.bas, false);
          const b = konumla(c.son, true);
          if (!a || !b) return null;
          const r = document.createRange();
          r.setStart(a[0], a[1]);
          r.setEnd(b[0], b[1]);
          return r;
        },
      });
      no = "";
    }
  }
  return result;
}

export type ReadingState = "idle" | "reading" | "paused";
export interface ReadingView {
  state: ReadingState;
  index: number;
  total: number;
  rate: number;
  volume: number;
  /** False after the learner scrolled away: the "Okunan yere dön" button shows. */
  following: boolean;
}

const EDGE = 24;

export class TopicReader {
  private parcalar: Parca[] = [];
  private sira = 0;
  private state: ReadingState = "idle";
  private following = true;
  private root: () => HTMLElement | null = () => null;
  private channel: SpeechChannel = pageChannel;
  private stopWatching: (() => void) | null = null;
  /** The bar (okuma-cubugu.ts) listens here. */
  onChange: ((v: ReadingView) => void) | null = null;

  constructor(
    private kaydirma: HTMLElement,
    private durum: (calisiyor: boolean) => void,
    /** pixels covered at the top by sticky bars when the page itself scrolls (study room on a phone) */
    private ustPay: () => number = () => 0,
    /** pixels covered at the bottom by fixed bars and the floating video */
    private altPay: () => number = () => 0,
  ) {}

  /**
   * Prepares the sentences of a topic. Pass a function when a framework may redraw the text: the sentence ranges
   * hold text nodes and a redraw detaches them (the highlight then sat at 0,0 and the page scrolled to the top on
   * every sentence). A detached range is rebuilt from the live element before it is highlighted.
   */
  yukle(kok: HTMLElement | (() => HTMLElement | null)): void {
    this.dur(true);
    this.root = typeof kok === "function" ? kok : () => kok;
    const first = this.root();
    this.parcalar = first ? splitSentences(first) : [];
    this.sira = 0;
  }

  get var(): boolean {
    return this.parcalar.length > 0;
  }

  get calisiyor(): boolean {
    return this.state === "reading";
  }

  get view(): ReadingView {
    return { state: this.state, index: this.sira, total: this.parcalar.length, rate: readSettings().hiz, volume: readVolume(), following: this.following };
  }

  private emit(): void {
    this.onChange?.(this.view);
  }

  baslat(): void {
    if (!speechSupported() || !this.var) return;
    if (this.sira >= this.parcalar.length) this.sira = 0;
    this.state = "reading";
    this.following = true;
    this.watchScroll();
    this.durum(true);
    this.repaintSoon();
    this.emit();
    this.read();
  }

  /** Pause keeps the place: playing again starts the same sentence. */
  duraklat(): void {
    if (this.state !== "reading") return;
    this.channel.cancel();
    this.state = "paused";
    this.durum(false);
    this.repaintSoon();
    this.emit();
  }

  devam(): void {
    if (this.state === "paused") this.baslat();
  }

  /** Stops speaking; `basa` also returns to the first sentence and clears the highlight. */
  dur(basa = false): void {
    const was = this.state;
    if (was !== "idle") this.channel.cancel();
    this.state = "idle";
    this.stopWatching?.();
    this.stopWatching = null;
    if (basa) {
      this.sira = 0;
      this.vurguSil();
    }
    if (was === "reading") this.durum(false);
    if (was !== "idle") this.emit();
  }

  /** Previous or next sentence; while paused the highlight moves and the reading stays paused. */
  atla(fark: -1 | 1): void {
    const hedef = this.sira + fark;
    if (hedef < 0 || hedef >= this.parcalar.length) return;
    this.sira = hedef;
    this.following = true;
    if (this.state === "reading") this.read();
    else {
      this.vurgula(this.parcalar[this.sira]!, true);
      this.emit();
    }
  }

  setRate(rate: number): void {
    saveRate(rate);
    if (this.state === "reading") this.read();
    else this.emit();
  }

  setVolume(volume: number): void {
    depoYaz(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
    if (this.state === "reading") this.read();
    else this.emit();
  }

  /** "Okunan yere dön": follows the reading again and brings the sentence into view. */
  followAgain(): void {
    this.following = true;
    const parca = this.parcalar[this.sira];
    if (parca) this.vurgula(parca, true);
    this.emit();
  }

  private read(): void {
    const parca = this.parcalar[this.sira];
    if (!parca) {
      this.sira = 0;
      this.vurguSil();
      this.state = "idle";
      this.stopWatching?.();
      this.stopWatching = null;
      this.durum(false);
      this.emit();
      return;
    }
    this.vurgula(parca, false);
    this.emit();
    this.kuyruk = this.sira;
    this.channel.speak(parca.text, this.secenek(this.sira));
  }

  /** Index of the last sentence handed to the engine; a sentence is queued once. */
  private kuyruk = -1;

  /**
   * Sentence i: when it starts, sentence i + 1 is queued behind it, so the engine moves on with no gap; the
   * highlight moves when the queued sentence starts. If a queued sentence never starts, its end check reads it anew.
   */
  private secenek(i: number): SpeakOptions {
    const { hiz, ses } = readSettings();
    return {
      rate: hiz,
      volume: readVolume(),
      voiceURI: ses,
      onStart: () => {
        if (i !== this.sira) {
          this.sira = i;
          const p = this.parcalar[i];
          if (p) this.vurgula(p, false);
          this.emit();
        }
        const next = this.parcalar[i + 1];
        if (next && this.kuyruk < i + 1) {
          this.kuyruk = i + 1;
          this.channel.enqueue(next.text, this.secenek(i + 1));
        }
      },
      onEnd: () => {
        const id = this.channel.current;
        const son = i + 1 >= this.parcalar.length;
        window.setTimeout(() => {
          if (this.state === "reading" && this.sira === i && this.channel.current === id) {
            this.sira = i + 1;
            this.read();
          }
        }, son ? 0 : 1500);
      },
      // The engine gave up on this sentence: keep the place so the play button continues from here.
      onError: () => this.duraklat(),
    };
  }

  /** The sentence's range, rebuilt from the live text when a redraw detached the old one. */
  private freshRange(parca: Parca): { parca: Parca; range: Range | null } {
    const range = parca.aralik();
    if (range?.startContainer.isConnected) return { parca, range };
    const root = this.root();
    if (root?.isConnected) {
      const fresh = splitSentences(root);
      const same = fresh[this.sira];
      if (same && fresh.length === this.parcalar.length) {
        this.parcalar = fresh;
        return { parca: same, range: same.aralik() };
      }
    }
    return { parca, range: null };
  }

  private vurgula(original: Parca, force: boolean): void {
    this.vurguSil();
    const { parca, range: r } = this.freshRange(original);
    if (r && "highlights" in CSS && typeof Highlight !== "undefined") {
      CSS.highlights.set("konu-okunan", new Highlight(r));
    } else {
      parca.blok.classList.add("konu-okunan-blok");
    }
    const rect = r?.getBoundingClientRect() ?? parca.blok.getBoundingClientRect();
    // A rectangle with no size means the text is detached or hidden: never scroll towards (0, 0).
    if (rect.width === 0 && rect.height === 0) return;
    this.gorunur(rect, force);
  }

  /**
   * The state callbacks redraw the study room, which replaces the text nodes under the highlight (a paused
   * sentence lost its highlight). Repaint the current sentence once the redraw is done; no scrolling.
   */
  private repaintSoon(): void {
    window.setTimeout(() => {
      if (this.state === "idle") return;
      const parca = this.parcalar[this.sira];
      if (!parca) return;
      const { parca: live, range } = this.freshRange(parca);
      this.vurguSil();
      if (range && "highlights" in CSS && typeof Highlight !== "undefined") CSS.highlights.set("konu-okunan", new Highlight(range));
      else live.blok.classList.add("konu-okunan-blok");
    }, 60);
  }

  private vurguSil(): void {
    if ("highlights" in CSS) CSS.highlights.delete("konu-okunan");
    document.querySelector(".konu-okunan-blok")?.classList.remove("konu-okunan-blok");
  }

  /** Learner scrolling (wheel, finger, keys) stops following; programmatic scrolling never fires these events. */
  private watchScroll(): void {
    if (this.stopWatching) return;
    const stop = (e: Event): void => {
      if ((e.target as Element | null)?.closest?.("[data-okuma-cubugu]")) return;
      if (e instanceof KeyboardEvent) {
        if (!["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(e.key)) return;
        if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, button, [contenteditable]")) return;
      }
      if (!this.following) return;
      this.following = false;
      this.emit();
    };
    const opts = { passive: true } as const;
    window.addEventListener("wheel", stop, opts);
    window.addEventListener("touchmove", stop, opts);
    window.addEventListener("keydown", stop);
    this.stopWatching = () => {
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stop);
    };
  }

  /** Scrolls only when the sentence has left the visible area (nearest-edge logic); never while the learner scrolls. */
  private gorunur(r: DOMRect, force: boolean): void {
    if (!force && !this.following) return;
    const sayfa = this.kaydirma === document.scrollingElement;
    const box = sayfa ? null : this.kaydirma.getBoundingClientRect();
    const alan = sayfa
      ? { top: this.ustPay(), bottom: innerHeight - this.altPay() }
      : { top: box!.top, bottom: box!.bottom - this.altPay() };
    if (r.top >= alan.top + EDGE && r.bottom <= alan.bottom - EDGE) return;
    // Out of view: bring the sentence to a quarter of the visible height from the top, so the next few sentences
    // read without another scroll (a taller block aligns its top).
    const wanted = alan.top + Math.max(EDGE, (alan.bottom - alan.top) * 0.25);
    const sakin = matchMedia("(prefers-reduced-motion: reduce)").matches;
    (sayfa ? window : this.kaydirma).scrollBy({ top: r.top - wanted, behavior: sakin ? "auto" : "smooth" });
  }
}
