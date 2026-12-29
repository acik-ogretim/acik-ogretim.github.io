// Debug lines for the console, off unless the reader turns on "Hata ayıklama kayıtları" in Settings (Zeki, 4 Dec 2026).
export const HATA_AYIKLAMA_ANAHTARI = "hata-ayiklama";

export function hataAyiklamaAcik(): boolean {
  try {
    return localStorage.getItem(HATA_AYIKLAMA_ANAHTARI) === "1";
  } catch {
    return false;
  }
}

/** console.log that stays silent unless debugging is on. */
export function iz(...parcalar: unknown[]): void {
  if (hataAyiklamaAcik()) console.log(...parcalar);
}
