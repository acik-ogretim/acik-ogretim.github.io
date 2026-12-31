export const UNIVERSITE_YILDIZ_ANAHTARI = "favorite-universities";

export function universiteYildizlari(depo?: Storage): string[] {
  try {
    const v: unknown = JSON.parse((depo ?? localStorage).getItem(UNIVERSITE_YILDIZ_ANAHTARI) ?? "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x))] : [];
  } catch {
    return [];
  }
}

export function universiteYildizDegistir(liste: readonly string[], id: string, secili: boolean): string[] {
  return secili ? [...new Set([...liste, id])] : liste.filter((x) => x !== id);
}
export function favorilerOnce<T>(liste: readonly T[], kimlik: (x: T) => string, favoriler: readonly string[]): T[] {
  const secili = new Set(favoriler);
  return [...liste.filter((x) => secili.has(kimlik(x))), ...liste.filter((x) => !secili.has(kimlik(x)))];
}
