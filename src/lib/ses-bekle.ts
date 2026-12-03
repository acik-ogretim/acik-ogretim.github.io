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
    if (bos || Date.now() - bas >= 300) fn();
    else setTimeout(bak, 20);
  };
  setTimeout(bak, 30);
}
