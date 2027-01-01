// Small, public navigation descriptors; the canonical question/lecture data is never copied.
import { ORTAK_BOLUM_ID, coursePath, canonicalDepartments, ortakHedefler } from "./kanonik";
import { getCourses, soruluDersIdleri } from "./api";
import { uniteNumaralari } from "./ders-baglami";
import { programFamilies } from "./program-families";
import type { Course, Department, University } from "./types";

export const pageDataPath = (...segments: string[]) => `/ajan/${segments.length ? segments.join("/") + "/" : ""}index.json`;
export const pageTextPath = (url: string) => `${url.replace(/\/$/, "")}/llms.txt`;
export const courseDataPath = (uni: string, course: string) => `/ders/${uni}/${course}/index.json`;

export function siteData(universities: readonly University[]) {
  return { v: 1, kind: "site", title: "Açık Öğretim Portal", url: "/",
    children: universities.map(uni => ({ title: uni.name, url: `/${uni.id}/`, data: pageDataPath(uni.id), text: pageTextPath(`/${uni.id}/`) })) };
}

export function universityData(uni: University) {
  return { v: 1, kind: "university", title: uni.name, url: `/${uni.id}/`, parent: pageDataPath(),
    children: programFamilies(uni.id, uni.departments).map(f => ({
      title: f.name, url: `/${uni.id}/${f.id}/`, data: pageDataPath(uni.id, f.id), text: pageTextPath(`/${uni.id}/${f.id}/`),
      ...(f.variants.length ? { variants: f.variants.map(v => ({ title: v.mode, url: `/${uni.id}/${v.department.id}/`, data: pageDataPath(uni.id, v.department.id), text: pageTextPath(`/${uni.id}/${v.department.id}/`) })) } : {}),
    })) };
}

export function programData(uni: University, dept: Department, courses: readonly Course[],
  shared: ReadonlyMap<string, string>, canonical: ReadonlyMap<string, string>, packages: ReadonlySet<string>) {
  const keys = new Set<string>();
  const children = courses.flatMap(c => {
    // Same semester and elective pool rules as the visible department page.
    if (c.kategori !== "yabanci-dil" && c.kategori !== "alan-disi-secmeli" && (c.semester < 1 || c.semester > dept.duration)) return [];
    const sharedId = shared.get(`${uni.id}/${c.id}`);
    const id = sharedId ?? c.id;
    if (keys.has(id)) return [];
    keys.add(id);
    const owner = sharedId ? ORTAK_BOLUM_ID : canonical.get(`${uni.id}/${id}`) ?? dept.id;
    return [{ title: c.name, ...(c.code ? { code: c.code } : {}), semester: c.semester,
      url: `${coursePath(uni.id, owner, id)}/`,
      ...(packages.has(`${uni.id}/${id}`) ? { data: courseDataPath(uni.id, id), text: pageTextPath(`${coursePath(uni.id, owner, id)}/`) } : {}) }];
  });
  return { v: 1, kind: "program", title: dept.name, url: `/${uni.id}/${dept.id}/`, parent: pageDataPath(uni.id), children };
}

export const pageDataResponse = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });

export async function loadProgramData(uni: University, dept: Department) {
  const [courses, shared, canonical] = await Promise.all([getCourses(uni.id, dept.id), ortakHedefler(), canonicalDepartments()]);
  const hasQuestions = await soruluDersIdleri(uni.id, courses, shared);
  const packages = new Set<string>();
  for (const c of courses) if (hasQuestions.has(c.id)) {
    const id = shared.get(`${uni.id}/${c.id}`) ?? c.id;
    if ((await uniteNumaralari(uni.id, id)).length) packages.add(`${uni.id}/${id}`);
  }
  return programData(uni, dept, courses, shared, canonical, packages);
}

type TextChild = { title: string; url: string; text?: string; data?: string; variants?: readonly TextChild[] };
export function pageDataText(page: { title: string; url: string; children: readonly TextChild[] }, json: string, parent: string) {
  const child = (c: TextChild, depth = ""): string[] => [
    `${depth}- [${c.title}](${c.text ?? c.url})${c.data ? ` · [JSON](${c.data})` : ""}`,
    ...(c.variants ?? []).flatMap(v => child(v, depth + "  ")),
  ];
  return [`# ${page.title}`, "", `- [Sayfa](${page.url})`, `- [Üst dizin](${parent})`, `- [Bu sayfanın JSON verileri](${json})`, "", "## Alt sayfalar", "", ...page.children.flatMap(c => child(c)), ""].join("\n");
}
export const textDataResponse = (value: string) => new Response(value, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
