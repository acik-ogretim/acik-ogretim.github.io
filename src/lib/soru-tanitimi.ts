// Remove the imported campaign label, not the question or its source.
const ETIKET = /\bLolonolo[ \t]+Ek[ \t]+Soru[ \t]*(?:[:：][ \t]*|(?=\r?$|<))/gim;
export function soruTanitiminiTemizle(text: string): string {
  return text.replace(ETIKET, "Ek soru: ");
}
