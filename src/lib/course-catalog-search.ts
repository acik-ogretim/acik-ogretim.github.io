import { normalizeCatalogSearch } from "./search";

export type CourseCatalogEntry = { key: string; name: string; code: string; semester: number; universityShort: string; department: string; departmentId?: string; programId?: string; degree?: string; url: string };

// Group exact canonical course keys, never titles; preserve the original course links.
export function courseCatalogSearchRows(entries: readonly CourseCatalogEntry[]) {
  const groups = new Map<string, CourseCatalogEntry[]>();
  for (const entry of entries) {
    const rows = groups.get(entry.key) ?? [];
    rows.push(entry);
    groups.set(entry.key, rows);
  }
  return [...groups.values()].map(rows => {
    const common = rows.find(r => r.departmentId === "ortak");
    const programs = rows.filter(r => r.departmentId !== "ortak");
    const primary = common ?? programs[0] ?? rows[0]!;
    const distinct = new Map(programs.map(r => [r.programId ?? r.departmentId ?? r.department, r]));
    const degrees = [...new Set(programs.flatMap(r => r.degree ? [r.degree] : []))];
    const semesters = [...new Set(programs.map(r => r.semester).filter(Boolean))];
    const shared = distinct.size > 1 || Boolean(common);
    const program = shared ? "Ortak ders" + (distinct.size > 1 ? " · " + distinct.size + " program" : "") : primary.department;
    return {
      baslik: primary.name,
      meta: [primary.universityShort, program, degrees.join(" / "), semesters.length === 1 ? semesters[0] + ". dönem" : ""].filter(Boolean).join(" · "),
      url: primary.url,
      n: normalizeCatalogSearch(rows.flatMap(r => [r.name,r.code,r.universityShort,r.department,r.degree ?? ""]).join(" ")),
    };
  });
}
