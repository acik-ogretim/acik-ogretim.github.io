// Read-aloud feedback after answers (Zeki, 4 Dec 2026: "Yanlış seçeneği seçiyorum, açıklama açılıp okunması lazım,
// arada okumuyor"). A fake phone speech engine swallows a speak() issued while a cancel() is still in flight and
// reports the cancelled sentence as `interrupted` late; 20 quick wrong and right answers in a row must each be read.
// Data: test-uni/course-senaryo (tests/e2e/fikstur.py writes it). Unit twin: src/lib/speech-channel.test.ts.
import { expect, test, type Page } from '@playwright/test';

const COURSE = '/test-uni/test-dept-active/course-senaryo';

/** Phone-like Web Speech engine; every accepted sentence is logged on window.__spoken. */
function phoneEngine() {
  const log: string[] = [];
  (window as unknown as { __spoken: string[] }).__spoken = log;
  Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  type Listener = () => void;
  class Utterance {
    lang = '';
    rate = 1;
    volume = 1;
    voice: unknown = null;
    onstart: Listener | null = null;
    onend: Listener | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    private listeners: Record<string, Listener[]> = {};
    constructor(public text: string) {}
    addEventListener(type: string, fn: Listener) {
      (this.listeners[type] ??= []).push(fn);
    }
    removeEventListener(type: string, fn: Listener) {
      this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== fn);
    }
    fire(type: 'start' | 'end' | 'error') {
      for (const fn of this.listeners[type] ?? []) fn();
      if (type === 'start') this.onstart?.();
      if (type === 'end') this.onend?.();
      if (type === 'error') this.onerror?.({ error: 'interrupted' });
    }
  }
  let current: Utterance | null = null;
  let cancelling = false;
  const engine = {
    get speaking() {
      return current !== null || cancelling;
    },
    pending: false,
    onvoiceschanged: null,
    paused: false,
    getVoices: () => [],
    speak(u: Utterance) {
      if (cancelling) return; // swallowed, no event at all
      current = u;
      setTimeout(() => {
        if (current !== u) return;
        log.push(u.text);
        u.fire('start');
        setTimeout(() => {
          if (current !== u) return;
          current = null;
          u.fire('end');
        }, 700); // a long explanation: the next answer arrives while it is still being read
      }, 15);
    },
    cancel() {
      const old = current;
      if (!old) return;
      current = null;
      cancelling = true;
      setTimeout(() => {
        cancelling = false;
        old.fire('error');
      }, 150);
    },
    pause() {},
    resume() {},
  };
  (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = Utterance;
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: engine });
}

async function setUp(page: Page) {
  await page.addInitScript(phoneEngine);
  await page.addInitScript(() => {
    localStorage.setItem('tur-goruldu', '1');
    localStorage.setItem('uyari-kapali', '1');
    localStorage.setItem('quiz-settings', JSON.stringify({ autoAdvance: false, readerMode: true }));
    document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style');
      s.textContent = 'astro-dev-toolbar{display:none!important}';
      document.head.append(s);
    });
  });
}

test('20 quick wrong and right answers: every answer is read, wrong ones with their explanation', async ({ page }) => {
  await setUp(page);
  await page.goto(COURSE);
  await page.waitForFunction(() => !!(window as unknown as { quizPlayer?: { calisma?: unknown } }).quizPlayer?.calisma);
  // A real gesture first: the page starts recording only after the learner interacts
  await page.keyboard.press('Shift');

  const wrongCard = page.locator('.question-card').nth(0);
  const rightCard = page.locator('.question-card').nth(1);
  for (let i = 0; i < 20; i++) {
    const wrong = i % 2 === 0;
    const card = wrong ? wrongCard : rightCard;
    await card.scrollIntoViewIfNeeded();
    // Each question can be answered once: forget the earlier answer so the same cards can be tapped again
    await page.evaluate(() => (window as unknown as { quizPlayer: { answeredQuestions: Set<string> } }).quizPlayer.answeredQuestions.clear());
    const before = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length);
    await card.locator(wrong ? '.option-item:not(.correct-option)' : '.option-item.correct-option').first().click();
    // The next answer comes quickly, while the engine may still be fading the last sentence
    await page.waitForTimeout(wrong ? 90 : 60);
    await expect
      .poll(() => page.evaluate((n) => (window as unknown as { __spoken: string[] }).__spoken.slice(n).join(' | '), before), { timeout: 4000, message: `answer ${i + 1} was not read` })
      .toContain(wrong ? 'Yanlış!' : 'Doğru!');
  }

  // The last wrong answer carries its explanation; nothing else talked over it
  const last = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.filter((t) => t.startsWith('Yanlış!')).at(-1));
  expect(last).toContain('Açıklama');
});
