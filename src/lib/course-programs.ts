import type { DersBolumu } from "./kanonik";

export type CourseProgramLink = { id: string; name: string; href: string };

/** Uses the actual courseDepartments relation, never course-title guesses or a university-wide count. */
export function courseProgramLinks(universityId: string, programs: readonly DersBolumu[]): CourseProgramLink[] {
  if (!/^[a-z0-9-]+$/.test(universityId)) return [];
  const seen = new Set<string>();
  const result: CourseProgramLink[] = [];
  for (const program of programs) {
    if (program.id === "ortak" || !/^[a-z0-9-]+$/.test(program.id) || !program.ad.trim() || seen.has(program.id)) continue;
    seen.add(program.id);
    result.push({ id: program.id, name: program.ad, href: `/${universityId}/${program.id}/` });
  }
  return result;
}
