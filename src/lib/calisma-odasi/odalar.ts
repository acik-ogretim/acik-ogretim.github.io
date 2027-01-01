// Courses that have a study room, "uni/ders" -> room page, read from the packaged room data so nothing is listed by hand.
import { eskiCalismaOdasi } from "../api";
import { canonicalDepartments, coursePath } from "../kanonik";

export type RoomManifestSummary = { uni: string; ders: string; konuSayisi?: number; konular?: unknown[]; video?: unknown; videolar?: unknown[]; medyalar?: { tur?: string; id?: string; kaynak?: string }[] };
const paketler = import.meta.glob<RoomManifestSummary>("../../../public/calisma/*/*/manifest.json", { eager: true, import: "default" });

/** Single manifest source for the room route and directory projections. */
export function calismaOdasiPaketleri(): RoomManifestSummary[] {
  return Object.values(paketler);
}

/** Room pages exist only under a course's canonical department (see [course]/calisma.astro). */
export async function calismaOdalari(): Promise<Map<string, string>> {
  const kanonik = await canonicalDepartments();
  return new Map(
    calismaOdasiPaketleri().flatMap((p): [string, string][] => {
      const anahtar = `${p.uni}/${p.ders}`;
      const bolum = kanonik.get(anahtar);
      return bolum && !eskiCalismaOdasi(p.uni, p.ders) ? [[anahtar, `${coursePath(p.uni, bolum, p.ders)}/calisma/`]] : [];
    }),
  );
}
