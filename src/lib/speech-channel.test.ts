// Fake phone speech engine: a speak() issued while a cancel() is still in flight is swallowed, and the cancelled
// sentence reports `interrupted` late. 20 wrong/right answers in a row must each end in a spoken sentence.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpeechChannel } from "./speech-channel";

class FakeUtterance {
  lang = "";
  rate = 1;
  volume = 1;
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  private listeners: Record<string, (() => void)[]> = {};
  constructor(public text: string) {}
  addEventListener(type: string, fn: () => void): void {
    (this.listeners[type] ??= []).push(fn);
  }
  removeEventListener(type: string, fn: () => void): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== fn);
  }
  fire(type: "start" | "end" | "error", error = "interrupted"): void {
    for (const fn of this.listeners[type] ?? []) fn();
    if (type === "start") this.onstart?.();
    if (type === "end") this.onend?.();
    if (type === "error") this.onerror?.({ error });
  }
}

class FakeEngine {
  current: FakeUtterance | null = null;
  queue: FakeUtterance[] = [];
  cancelling = false;
  spoken: string[] = [];
  swallowed = 0;
  get speaking(): boolean {
    return this.current !== null || this.cancelling;
  }
  get pending(): boolean {
    return this.queue.length > 0;
  }
  getVoices(): never[] {
    return [];
  }
  speak(u: FakeUtterance): void {
    if (this.cancelling) {
      this.swallowed++;
      return;
    }
    if (this.current) return void this.queue.push(u);
    this.begin(u);
  }
  private begin(u: FakeUtterance): void {
    this.current = u;
    setTimeout(() => {
      if (this.current !== u) return;
      this.spoken.push(u.text);
      u.fire("start");
      setTimeout(() => {
        if (this.current !== u) return;
        this.current = null;
        u.fire("end");
        const next = this.queue.shift();
        if (next) this.begin(next);
      }, 80);
    }, 15);
  }
  cancel(): void {
    const old = this.current;
    this.queue = [];
    if (!old) return;
    this.current = null;
    this.cancelling = true;
    setTimeout(() => {
      this.cancelling = false;
      old.fire("error", "interrupted");
    }, 120);
  }
}

let engine: FakeEngine;

beforeEach(() => {
  vi.useFakeTimers();
  engine = new FakeEngine();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
  vi.stubGlobal("speechSynthesis", engine);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fake phone engine", () => {
  it("reproduces the old bug: cancel() then speak() at once is swallowed and nothing is read", async () => {
    engine.speak(new FakeUtterance("Birinci"));
    await vi.advanceTimersByTimeAsync(30);
    engine.cancel();
    engine.speak(new FakeUtterance("Yanlış! Açıklama"));
    await vi.advanceTimersByTimeAsync(2000);
    expect(engine.swallowed).toBe(1);
    expect(engine.spoken).not.toContain("Yanlış! Açıklama");
  });
});

describe("SpeechChannel", () => {
  it("speaks at once when the engine is idle (inside the tap, as iOS needs)", () => {
    const ch = new SpeechChannel();
    ch.speak("Doğru!");
    expect(engine.current?.text).toBe("Doğru!");
  });

  it("reads the explanation after every one of 20 quick wrong/right answers", async () => {
    const ch = new SpeechChannel();
    const ended: string[] = [];
    for (let i = 0; i < 20; i++) {
      const text = i % 2 === 0 ? `Yanlış! Açıklama ${i}` : `Doğru! ${i}`;
      ch.speak(text, { onEnd: () => ended.push(text) });
      await vi.advanceTimersByTimeAsync(40); // the next tap comes while the last sentence is still fading
    }
    await vi.advanceTimersByTimeAsync(3000);
    // Only the newest request finishes; none of the replaced ones ended late or cut it.
    expect(ended).toEqual(["Doğru! 19"]);
    expect(engine.spoken.at(-1)).toBe("Doğru! 19");
  });

  it("speaks the explanation after a wrong answer that interrupts a sentence in progress", async () => {
    const ch = new SpeechChannel();
    ch.speak("Soru metni");
    await vi.advanceTimersByTimeAsync(30);
    const done = vi.fn();
    ch.speak("Yanlış! Doğru cevap: B. Açıklama: ...", { onEnd: done });
    await vi.advanceTimersByTimeAsync(2000);
    expect(engine.spoken).toContain("Yanlış! Doğru cevap: B. Açıklama: ...");
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("does not run the callbacks of a cancelled request", async () => {
    const ch = new SpeechChannel();
    const end = vi.fn();
    const error = vi.fn();
    ch.speak("Birinci", { onEnd: end, onError: error });
    await vi.advanceTimersByTimeAsync(30);
    ch.cancel();
    await vi.advanceTimersByTimeAsync(2000);
    expect(end).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("passes rate and volume to the sentence", () => {
    const ch = new SpeechChannel();
    ch.speak("Deneme", { rate: 1.5, volume: 0.4 });
    expect(engine.current?.rate).toBe(1.5);
    expect(engine.current?.volume).toBe(0.4);
  });
});
