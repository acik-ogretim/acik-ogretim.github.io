// Starred departments are stored as "<uni>/<department>". The same department id exists at several universities
// (çocuk gelişimi at Anadolu, ATA and AUZEF): a bare id starred all of them and the list opened the first one
// (Zeki, 4 Dec 2026). Bare ids saved before that still count for every university until they are changed.

export const BOLUM_YILDIZ_ANAHTARI = "favorite-departments";

export function bolumYildizlari(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(BOLUM_YILDIZ_ANAHTARI) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  } catch {
    return [];
  }
}

function yaz(liste: string[]): void {
  try {
    localStorage.setItem(BOLUM_YILDIZ_ANAHTARI, JSON.stringify(liste));
  } catch {
    // Storage blocked: the star lasts for this page only.
  }
}

export function bolumYildizliMi(liste: readonly string[], uni: string, bolum: string): boolean {
  return liste.includes(`${uni}/${bolum}`) || liste.includes(bolum);
}

/** Stars or unstars one department of one university; an old bare id goes too when it is unstarred. */
export function bolumYildizDegistir(uni: string, bolum: string): string[] {
  const liste = bolumYildizlari();
  const yeni = bolumYildizliMi(liste, uni, bolum)
    ? liste.filter((x) => x !== `${uni}/${bolum}` && x !== bolum)
    : [...liste, `${uni}/${bolum}`];
  yaz(yeni);
  return yeni;
}

/** Turns old bare ids into one "<uni>/<department>" entry per university that has the department, and saves. */
export function bolumYildizlariniAc(harita: Record<string, readonly { uni: string }[]>): string[] {
  const liste = bolumYildizlari();
  const yeni: string[] = [];
  const ekle = (k: string) => {
    if (!yeni.includes(k)) yeni.push(k);
  };
  for (const x of liste) {
    if (x.includes("/")) ekle(x);
    else for (const b of harita[x] ?? []) ekle(`${b.uni}/${x}`);
  }
  if (yeni.length !== liste.length || yeni.some((x, i) => x !== liste[i])) yaz(yeni);
  return yeni;
}
