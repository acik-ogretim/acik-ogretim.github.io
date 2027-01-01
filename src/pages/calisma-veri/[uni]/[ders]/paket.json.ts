// Legacy discovery address, v2: a small index to the canonical public room manifest and unit files.
// v1 returned the entire raw src room. That duplicated deployed data and bypassed private-room projection.
// Consumers must follow `manifest` and the unit addresses; no raw room is read by this route.
import type { APIRoute, GetStaticPaths } from "astro";
import { calismaPaketPointer } from "../../../../lib/calisma-odasi/paket-pointer";
import type { CalismaManifesti } from "../../../../lib/calisma-odasi/sema";

export const getStaticPaths = (async () => {
  const manifestler = import.meta.glob<CalismaManifesti>("../../../../../public/calisma/*/*/manifest.json", { eager: true, import: "default" });
  return Object.values(manifestler).map((m) => ({
    params: { uni: m.uni, ders: m.ders },
    props: { pointer: calismaPaketPointer(m) },
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(JSON.stringify(props.pointer), { headers: { "Content-Type": "application/json" } });
