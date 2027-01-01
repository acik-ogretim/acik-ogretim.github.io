import type { APIRoute } from "astro";
import { llmsTamMetni } from "../lib/llms";
import { uniteNumaralari } from "../lib/ders-baglami";
import { katalog, metinYaniti } from "../lib/site-haritasi";

export const GET: APIRoute = async ({ site }) => {
  const unis = await katalog();
  const paketler = new Set<string>();
  // Same memoized criterion as the actual /ders/<uni>/<course>/index.json producer.
  for (const k of unis) for (const d of k.dersler) {
    if ((await uniteNumaralari(k.uni.id, d.ders.id)).length) paketler.add(`${k.uni.id}/${d.ders.id}`);
  }
  return metinYaniti(llmsTamMetni(site, unis, paketler), "text/markdown");
};
