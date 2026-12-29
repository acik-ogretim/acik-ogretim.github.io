// Web Speech on phones: a speak() issued right after cancel() is dropped and pause() ends the utterance (Zeki, 4 Dec 2026).

/** Phone and tablet speech engines. */
export function mobilSes(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** Runs fn as soon as the engine has finished a cancel() (phones), at most 300 ms later; desktop at once. */
export function iptalSonra(fn: () => void): void {
  if (!mobilSes()) return void setTimeout(fn, 10);
  const bas = Date.now();
  const bak = (): void => {
    const bos = !speechSynthesis.speaking && !speechSynthesis.pending;
    if (bos || Date.now() - bas >= 300) fn(); // 900 ms felt slow (Zeki); a sentence swallowed meanwhile is retried by konus()
    else setTimeout(bak, 20);
  };
  setTimeout(bak, 30);
}

/**
 * speak() with a start check. While a cancelled sentence is still fading out (iPhone), the engine can swallow the
 * new utterance without any start, end or error event, and the reading goes silent for good (Zeki, 4 Dec 2026).
 * If nothing has started and the engine sits idle, the same utterance is spoken again, at most `deneme` times.
 * `gecerli` returns false once the caller has moved on (a new topic or question), so a stale sentence is never revived.
 */
export function konus(u: SpeechSynthesisUtterance, gecerli: () => boolean, deneme = 3, bekle = 1200): void {
  let olay = false;
  const gordu = (): void => {
    olay = true;
  };
  u.addEventListener("start", gordu);
  u.addEventListener("end", gordu);
  u.addEventListener("error", gordu);
  speechSynthesis.speak(u);
  const bak = (kalan: number): void => {
    if (olay || !gecerli()) return;
    // Still queued behind the fading sentence: give it more time instead of speaking twice.
    if (speechSynthesis.speaking || speechSynthesis.pending) return void setTimeout(() => bak(kalan), bekle);
    if (kalan <= 0) return;
    u.removeEventListener("start", gordu);
    u.removeEventListener("end", gordu);
    u.removeEventListener("error", gordu);
    konus(u, gecerli, kalan - 1, bekle);
  };
  setTimeout(() => bak(deneme), bekle);
}
