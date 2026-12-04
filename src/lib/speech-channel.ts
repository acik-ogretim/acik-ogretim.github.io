// One speech channel for everything the site reads aloud: the study room read-aloud player (konu-okuma.ts) and the
// feedback after a wrong answer (quiz-player.ts). Every request gets an id; callbacks of an older request are
// dropped, so a late `end`/`error` of a cancelled sentence can never cut a newer one (Zeki, 4 Dec 2026: "Yanlış
// seçeneği seçiyorum, açıklama okunması lazım, arada okumuyor").
//
// Why the reading went silent now and then:
// - `speak()` right after `cancel()` is dropped by phone engines: a busy engine is cancelled and the new sentence waits
//   for the cancel to finish (iptalSonra); an idle engine is spoken to at once, inside the tap, which iOS Safari needs
//   (a speak() outside the user gesture is blocked).
// - A cancelled sentence fires `error: interrupted` late and used to stop the new one: callbacks check the request id.
// - A swallowed sentence (no start, end or error) is spoken again by konus().
import { iptalSonra, konus } from "./ses-bekle";
import { sesSec } from "./ses-sec";

export interface SpeakOptions {
  rate?: number;
  /** 0 to 1. */
  volume?: number;
  voiceURI?: string;
  onStart?: () => void;
  onEnd?: () => void;
  /** Engine error other than a cancel; the request is over. */
  onError?: (error: string) => void;
}

export const speechSupported = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

export class SpeechChannel {
  private seq = 0;

  /** Id of the newest request; a callback with an older id is stale. */
  get current(): number {
    return this.seq;
  }

  /** Speaks `text`, replacing whatever is being read. Returns the request id. */
  speak(text: string, o: SpeakOptions = {}): number {
    const id = ++this.seq;
    if (!speechSupported()) return id;
    const live = (): boolean => id === this.seq;
    const start = (retry: boolean): void => {
      if (!live()) return;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = o.rate ?? 1;
      u.volume = o.volume ?? 1;
      sesSec(u, o.voiceURI ?? "");
      u.onstart = () => {
        if (live()) o.onStart?.();
      };
      u.onend = () => {
        if (live()) o.onEnd?.();
      };
      u.onerror = (e) => {
        if (!live()) return;
        if ((e.error === "interrupted" || e.error === "canceled") && retry) {
          // A late cancel of the previous sentence hit this one: say it once more instead of going silent.
          iptalSonra(() => start(false));
          return;
        }
        o.onError?.(e.error);
      };
      konus(u, live);
    };
    if (speechSynthesis.speaking || speechSynthesis.pending) {
      speechSynthesis.cancel();
      iptalSonra(() => start(true));
    } else {
      start(true);
    }
    return id;
  }

  /**
   * Queues `text` behind the sentence being read, without cancelling it, under the same request id: the engine
   * starts it with no idle gap (Zeki, 4 Dec 2026: the pause between sentences and list items was too long).
   */
  enqueue(text: string, o: SpeakOptions = {}): void {
    if (!speechSupported()) return;
    const id = this.seq;
    const live = (): boolean => id === this.seq;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = o.rate ?? 1;
    u.volume = o.volume ?? 1;
    sesSec(u, o.voiceURI ?? "");
    u.onstart = () => {
      if (live()) o.onStart?.();
    };
    u.onend = () => {
      if (live()) o.onEnd?.();
    };
    u.onerror = (e) => {
      if (live() && e.error !== "interrupted" && e.error !== "canceled") o.onError?.(e.error);
    };
    konus(u, live);
  }

  /** Stops the reading and makes every pending callback stale. */
  cancel(): void {
    this.seq++;
    if (speechSupported()) speechSynthesis.cancel();
  }
}

/** One channel for the whole page: players that must not talk over each other share it. */
export const pageChannel = new SpeechChannel();
