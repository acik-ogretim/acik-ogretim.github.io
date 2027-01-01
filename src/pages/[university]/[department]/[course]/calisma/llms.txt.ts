import type { APIRoute, GetStaticPaths } from "astro";
import { getCourses, getUniversities } from "../../../../../lib/api";
import { uniteNumaralari } from "../../../../../lib/ders-baglami";
import { calismaOdalari } from "../../../../../lib/calisma-odasi/odalar";
import { pageTextPath, textDataResponse } from "../../../../../lib/page-data";
export const getStaticPaths = (async () => [...await calismaOdalari()].map(([key, room]) => {
  const [university, department, course] = room.split("/").filter(Boolean);
  return { params: { university, department, course }, props: { key, room } };
})) satisfies GetStaticPaths;
export const GET: APIRoute = async ({ props }) => {
  const { key, room } = props as { key: string; room: string };
  const [uni, dept, course] = room.split("/").filter(Boolean);
  const [universities, courses, units] = await Promise.all([getUniversities(), getCourses(uni, dept), uniteNumaralari(uni, course)]);
  const title = [universities.find(u => u.id === uni)?.name, courses.find(c => c.id === course)?.name, "Çalışma odası"].filter(Boolean).join(" · ");
  const parent = room.replace(/calisma\/$/, "");
  return textDataResponse([
    `# ${title}`, "", `- [Çalışma odası](${room})`,
    units.length ? `- [Ders veri dizini](${pageTextPath(parent)})` : `- [Ders sayfası](${parent})`,
    `- [Çalışma odası verileri (JSON)](/calisma/${key}/manifest.json)`,
    `- [Ünite dosyaları (JSON)](/calisma-veri/${key}/paket.json)`,
    "Manifest ve ünite dosyaları, yayımlanmış konu anlatımlarına ve medya bağlantılarına işaret eder.", "",
  ].join("\n"));
};
