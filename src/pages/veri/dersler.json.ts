// Catalog of every course for the chat's find-course tool; prerendered at build.
import type { APIRoute } from "astro";
import { getCourses, getUniversities } from "../../lib/api";
import { ORTAK_BOLUM_ID, ortakHedefler } from "../../lib/kanonik";

export const GET: APIRoute = async () => {
  const ortak = await ortakHedefler();
  const out = [];
  for (const uni of await getUniversities()) {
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
          url: ortakId ? `/${uni.id}/${ORTAK_BOLUM_ID}/${ortakId}/?bolum=${encodeURIComponent(dept.id)}` : `/${uni.id}/${dept.id}/${c.id}/`,
        });
      }
    }
  }
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
};
