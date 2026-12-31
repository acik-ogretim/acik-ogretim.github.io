/** Aggregate public course signals only. No answer, query, student, session or stored history. */
export const COURSE_EVENTS = ["course_open", "study_room_open", "quiz_start", "offline_download_complete", "course_search_select"] as const;
export type CourseEvent = typeof COURSE_EVENTS[number];
const INSTITUTIONS = new Set(["anadolu-aof", "ataturk-aof", "auzef", "ankuzef"]);
const slug = /^[a-z0-9][a-z0-9-]{0,99}$/;
export const DOWNLOAD_COMPLETE_EVENT = "portal:course-download-complete";
export type PublicCourse = { institution_id: string; course_id: string; kind: "course" | "room" };
export function publicCourseFromUrl(raw: string, origin: string): PublicCourse | null {
  try {
    const u = new URL(raw, origin);
    if (u.origin !== origin) return null;
    const p = u.pathname.replace(/\/$/, "").split("/").slice(1);
    if (p.length !== 3 && !(p.length === 4 && p[3] === "calisma")) return null;
    if (!INSTITUTIONS.has(p[0]) || !slug.test(p[1]) || !slug.test(p[2])) return null;
    return { institution_id: p[0], course_id: p[2], kind: p.length === 4 ? "room" : "course" };
  } catch { return null; }
}
export function courseEventParams(action: unknown, course: PublicCourse | null, safeLocation: string) {
  if (!COURSE_EVENTS.includes(action as CourseEvent) || !course || !INSTITUTIONS.has(course.institution_id) || !slug.test(course.course_id)) return null;
  if (action === "study_room_open" ? course.kind !== "room" : course.kind !== "course") return null;
  // Construct fields from scratch: do not forward a click event, dataset or URL parameters.
  return { institution_id: course.institution_id, course_id: course.course_id, page_location: safeLocation, page_referrer: "" };
}
