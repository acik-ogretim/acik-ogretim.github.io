import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { konus } from "./ses-bekle";

class Soz extends EventTarget {}

function motor(yut: number) {
  const m = { speaking: false, pending: false, konusulan: 0, speak: (u: Soz) => {} };
  m.speak = (u: Soz) => {
    m.konusulan++;
    if (m.konusulan > yut) u.dispatchEvent(new Event("start"));
  };
  return m;
}

describe("konus", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("speaks a swallowed sentence again once the engine is idle", () => {
    const m = motor(1);
    vi.stubGlobal("speechSynthesis", m);
    konus(new Soz() as unknown as SpeechSynthesisUtterance, () => true);
    vi.advanceTimersByTime(1200);
    expect(m.konusulan).toBe(2);
    vi.advanceTimersByTime(5000);
    expect(m.konusulan).toBe(2);
  });

  it("never revives a sentence the caller has left", () => {
    const m = motor(9);
    vi.stubGlobal("speechSynthesis", m);
    konus(new Soz() as unknown as SpeechSynthesisUtterance, () => false);
    vi.advanceTimersByTime(10_000);
    expect(m.konusulan).toBe(1);
  });

  it("waits while the old sentence is still fading, then gives up after the retries", () => {
    const m = motor(99);
    m.speaking = true;
    vi.stubGlobal("speechSynthesis", m);
    konus(new Soz() as unknown as SpeechSynthesisUtterance, () => true);
    vi.advanceTimersByTime(3600);
    expect(m.konusulan).toBe(1);
    m.speaking = false;
    vi.advanceTimersByTime(20_000);
    expect(m.konusulan).toBe(4);
  });
});
