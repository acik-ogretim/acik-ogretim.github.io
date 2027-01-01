import type { CalismaManifesti } from "./sema";

/** Versioned discovery response for callers of the former full-room endpoint.
 * Only links to the existing public projection are carried here, never raw book data. */
export function calismaPaketPointer(manifest: Pick<CalismaManifesti, "uni" | "ders" | "uniteler">) {
  const { uni, ders, uniteler } = manifest;
  const segment = /^[a-z0-9-]+$/;
  if (!segment.test(uni) || !segment.test(ders)) throw new Error("Invalid study room identity");
  const base = `/calisma/${uni}/${ders}`;
  const urls = uniteler.map(({ no, adres }) => {
    if (!Number.isInteger(no) || no < 1 || adres !== `${base}/unite-${String(no).padStart(2, "0")}.json`) {
      throw new Error("Invalid study room unit address");
    }
    return { no, adres };
  });
  return { v: 2 as const, kind: "calisma-manifest-pointer" as const, uni, ders, manifest: `${base}/manifest.json`, uniteler: urls };
}
