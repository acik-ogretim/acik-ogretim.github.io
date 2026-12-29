// Courses that have a study room, "uni/ders" -> room page, read from the packaged room data so nothing is listed by hand.
import { eskiCalismaOdasi } from "../api";
import { canonicalDepartments, coursePath } from "../kanonik";

const paketler = import.meta.glob<{ uni: string; ders: string }>("../../../public/calisma/*/*/manifest.json", { eager: true, import: "default" });

/** Room pages exist only under a course's canonical department (see [course]/calisma.astro). */
export async function calismaOdalari(): Promise<Map<string, string>> {
  const kanonik = await canonicalDepartments();
  return new Map(
    Object.values(paketler).flatMap((p): [string, string][] => {
      const anahtar = `${p.uni}/${p.ders}`;
      const bolum = kanonik.get(anahtar);
      return bolum && !eskiCalismaOdasi(p.uni, p.ders) ? [[anahtar, `${coursePath(p.uni, bolum, p.ders)}/calisma/`]] : [];
    }),
  );
}
