// Catalog of every course for the chat's find-course tool; prerendered at build.
import type { APIRoute } from "astro";
import { getCourses, getUniversities } from "../../lib/api";
import { ORTAK_BOLUM_ID, ortakHedefler } from "../../lib/kanonik";
import { dereceAdi } from "../../lib/derece";
import { programFamilies } from "../../lib/program-families";

export const GET: APIRoute = async () => {
  const ortak = await ortakHedefler();
  const out = [];
  for (const uni of await getUniversities()) {
    const families = new Map(programFamilies(uni.id, uni.departments ?? []).flatMap(f => [f.id, ...f.variants.map(v => v.department.id)].map(id => [id, f.id] as const)));
    for (const dept of uni.departments || []) {
      for (const c of await getCourses(uni.id, dept.id)) {
        const ortakId = dept.id !== ORTAK_BOLUM_ID ? ortak.get(`${uni.id}/${c.id}`) : undefined;
        out.push({
          key: `${uni.id}/${ortakId ?? c.id}`,
          name: c.name,
          code: c.code,
          semester: c.semester,
          university: uni.name,
          universityShort: uni.shortName,
          department: dept.name,
          departmentId: dept.id,
          programId: families.get(dept.id) ?? dept.id,
          degree: dept.id === ORTAK_BOLUM_ID ? "" : dereceAdi(dept.degree),
          url: ortakId ? `/${uni.id}/${ORTAK_BOLUM_ID}/${ortakId}/?bolum=${encodeURIComponent(dept.id)}` : `/${uni.id}/${dept.id}/${c.id}/`,
        });
      }
    }
  }
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
};
