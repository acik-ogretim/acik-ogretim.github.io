// Readable name of a page for the visit list (/istatistik): the counter reports bare paths, and a path the name
// map does not know must still never be shown as "/cevrimdisi/" or "/anadolu-aof/.../turk-dili-i". Order of tries:
// the exact page, a sub-page of a known page ("Materyaller · Ders"), the nearest known parent plus the words of the
// rest, and finally the words of the last segment.

/** Sub-pages of a course page and the label put before the course name. */
const SUBPAGES: Record<string, string> = {
  materyaller: "Materyaller",
  calisma: "Çalışma odası",
  ozet: "Özet",
};

/** "/a/b" "a/b/?x=1#y" "/a/b/index.html" all become "/a/b/"; the home page is "/". */
export function normalizePath(raw: string): string {
  const path = (raw.split(/[?#]/)[0] ?? "").replace(/index\.html$/, "").replace(/\.html$/, "");
  const withSlashes = `/${path}/`.replace(/\/{2,}/g, "/");
  return withSlashes;
}

/** "turk-dili-i" -> "Turk dili i": the words of a slug (a last resort, never the raw path). */
export function humanizeSlug(slug: string): string {
  const words = decodeURIComponent(slug).replace(/[-_.]+/g, " ").trim();
  return words ? words.charAt(0).toLocaleUpperCase("tr") + words.slice(1) : "Ana sayfa";
}

/** `names` maps normalized paths ("/", "/yedek/", "/uni/bolum/ders/") to their names. */
export function pageName(raw: string, names: Readonly<Record<string, string>>): string {
  const path = normalizePath(raw);
  const exact = names[path];
  if (exact) return exact;
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0) return names["/"] ?? "Ana sayfa";

  const last = segments[segments.length - 1] ?? "";
  const parent = `/${segments.slice(0, -1).join("/")}/`.replace(/^\/\/$/, "/");
  const label = SUBPAGES[last];
  if (label && names[parent]) return `${label} · ${names[parent]}`;
  // The old study-room address /calisma/<ders>/ names only the course
  if (segments.length === 2 && segments[0] === "calisma") return `${SUBPAGES.calisma} · ${humanizeSlug(segments[1] ?? "")}`;

  // Nearest known parent, then the words of what is left
  for (let n = segments.length - 1; n >= 1; n--) {
    const ancestor = names[`/${segments.slice(0, n).join("/")}/`];
    if (ancestor) return `${ancestor} · ${segments.slice(n).map(humanizeSlug).join(" · ")}`;
  }
  return humanizeSlug(last);
}
