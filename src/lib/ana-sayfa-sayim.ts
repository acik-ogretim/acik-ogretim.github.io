/** Home figures are catalog identities and placements, not question totals. */
export type KatalogKaydi = {
  uni: string;
  bolum: string;
  id: string;
  soruVar: boolean;
};
export function katalogSay(kayitlar: readonly KatalogKaydi[], ortak: ReadonlyMap<string, string>) {
  const dersler = new Set<string>(), sorulu = new Set<string>(), eslesmeler = new Set<string>();
  for (const k of kayitlar) {
    if (k.uni.startsWith("test-")) continue;
    const id = ortak.get(`${k.uni}/${k.id}`) ?? k.id;
    const kimlik = `${k.uni}/${id}`;
    dersler.add(kimlik);
    if (k.soruVar) sorulu.add(kimlik);
    if (k.bolum !== "ortak") eslesmeler.add(`${k.uni}/${k.bolum}/${id}`);
  }
  return { dersler: dersler.size, sorulu: sorulu.size, eslesmeler: eslesmeler.size };
}
/** A learner may have favorites or wrong answers without a recorded position. */
export const bugunGoster = (sonVar: boolean, tekrar: number, favori: number): boolean =>
  sonVar || tekrar > 0 || favori > 0;
