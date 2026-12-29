// /calisma-veri/<üniversite>/<ders>/paket.json: the study room's data (media transcripts, topics with book text,
// explanations and concept list). It used to sit inside the page as an inline JSON script, which made a study room
// page 3.4 MB (3.05 MB of it this JSON, Öğretim Tasarımı, 23 Nov 2026). As its own file the browser and the
// service worker cache it once and the page HTML stays small.
import type { APIRoute, GetStaticPaths } from "astro";
import fs from "node:fs/promises";
import path from "node:path";

export const getStaticPaths = (async () => {
  const manifestler = import.meta.glob<{ ders: string; uni: string }>("../../../../../public/calisma/*/*/manifest.json", { eager: true, import: "default" });
  return Object.values(manifestler).map((m) => ({ params: { uni: m.uni, ders: m.ders } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const uni = String(params.uni ?? "");
  const ders = String(params.ders ?? "");
  const dosya = uni === "ataturk-aof" ? `${ders}.json` : `${uni}--${ders}.json`;
  const yol = path.resolve(process.cwd(), "src/data/calisma-odasi", dosya);
  const govde = await fs.readFile(yol, "utf8");
  return new Response(govde, { headers: { "Content-Type": "application/json" } });
};
