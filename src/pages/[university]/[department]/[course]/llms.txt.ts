import type { APIRoute, GetStaticPaths } from "astro";
import { calismaOdalari } from "../../../../lib/calisma-odasi/odalar";
import { uniteNumaralari } from "../../../../lib/ders-baglami";
import { courseDataPath, pageTextPath, textDataResponse } from "../../../../lib/page-data";
import { katalog, type KatalogDersi } from "../../../../lib/site-haritasi";
export const getStaticPaths = (async () => {
  const odalar = await calismaOdalari();
  return (await katalog()).flatMap(k => k.dersler.map(d => ({ params: { university: d.uni.id, department: d.bolum.id, course: d.ders.id }, props: { d, oda: odalar.get(`${d.uni.id}/${d.ders.id}`) } })));
}) satisfies GetStaticPaths;
export const GET: APIRoute = async ({ props }) => {
  const { d, oda } = props as { d: KatalogDersi; oda?: string };
  const units = await uniteNumaralari(d.uni.id, d.ders.id);
  return textDataResponse([
    `# ${d.uni.name} · ${d.ders.name}`, "",
    `- [Ders sayfası](${d.yol})`, `- [Üst dizin](${pageTextPath(`/${d.uni.id}/${d.bolum.id}/`)})`,
    ...(units.length ? [`- [Ders verilerinin tam dizini (JSON)](${courseDataPath(d.uni.id, d.ders.id)})`, "Dizin, ünite soru ve açıklamalarını, mevcut medya dosyalarını ve sürüm bilgilerini listeler."] : []),
    ...(oda ? [`- [Çalışma odası veri dizini](${pageTextPath(oda)})`] : []), "",
  ].join("\n"));
};
