// Progress that an early version of the site wrote under one shared key, `quiz-progress-default-course` (the quiz ran
// on the home page then and had no course in its address). That record shows up on /ilerleme as "default-course".
// The current code never writes it (quiz-player.ts has no such fallback any more); this module moves what is
// already there to the real courses, without deleting anything:
// - while a course page loads, the entries whose question ids belong to that course move into the course record;
// - /ilerleme and the home page first look for the owner of the remaining ids in the other records of this device
//   (quiz-progress-<course>, cevaplar-<course>): the same question id there names the course;
// - what cannot be matched stays where it is and is shown as "Diğer"; the raw key is never shown.
import { cevaplarAnahtari, depoOku, depoYaz } from "./calisma-durumu";

export const LEGACY_PROGRESS_SLUG = "default-course";
export const LEGACY_PROGRESS_KEY = `quiz-progress-${LEGACY_PROGRESS_SLUG}`;
export const OTHER_LABEL = "Diğer";

export type Progress = Record<string, boolean[]>;

/** Rows named by this id are the shared legacy record. */
export const isLegacySlug = (slug: string): boolean => slug === LEGACY_PROGRESS_SLUG;

function toProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Progress = {};
  for (const [id, results] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(results) && results.every((r) => typeof r === "boolean")) out[id] = results as boolean[];
  }
  return out;
}

function read(key: string): Progress {
  const raw = depoOku(key);
  if (!raw) return {};
  try {
    return toProgress(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** A "#2" duplicate suffix of a persistent card key does not belong to the question id. */
const baseId = (id: string): string => id.split("#")[0] ?? id;

/** Moves the entries of `legacy` whose id is in `ids` into `target` (older results first, the last two kept). */
export function moveEntries(legacy: Progress, target: Progress, ids: ReadonlySet<string>): { legacy: Progress; target: Progress; moved: number } {
  const rest: Progress = {};
  const merged: Progress = { ...target };
  let moved = 0;
  for (const [id, results] of Object.entries(legacy)) {
    if (ids.has(id)) {
      merged[id] = [...results, ...(merged[id] ?? [])].slice(-2);
      moved++;
    } else rest[id] = results;
  }
  return { legacy: rest, target: merged, moved };
}

function writeLegacy(rest: Progress): void {
  depoYaz(LEGACY_PROGRESS_KEY, Object.keys(rest).length ? JSON.stringify(rest) : null);
}

/**
 * Course page: claims the legacy entries of this course's questions. Returns the new course record, or null when
 * nothing moved. `ids` are the question ids of the course (data ids and persistent keys).
 */
export function claimForCourse(courseProgress: Progress, ids: Iterable<string>): Progress | null {
  const legacy = read(LEGACY_PROGRESS_KEY);
  if (Object.keys(legacy).length === 0) return null;
  const known = new Set<string>();
  for (const id of ids) {
    known.add(id);
    known.add(baseId(id));
  }
  const result = moveEntries(legacy, courseProgress, known);
  if (result.moved === 0) return null;
  writeLegacy(result.legacy);
  return result.target;
}

/** Question ids a stored record mentions (progress and answer records are both objects keyed by question id). */
function idsIn(key: string): string[] {
  const raw = depoOku(key);
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
  } catch {
    return [];
  }
}

/** Course record keys on this device: quiz-progress-<course> and cevaplar-<course> name the owner of an id. */
function ownersFromRecords(): Map<string, string> {
  const owners = new Map<string, string>();
  const answersPrefix = cevaplarAnahtari("");
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === LEGACY_PROGRESS_KEY) continue;
      let slug = "";
      if (key.startsWith("quiz-progress-")) slug = key.slice("quiz-progress-".length);
      else if (key.startsWith(answersPrefix)) slug = key.slice(answersPrefix.length);
      if (!slug || isLegacySlug(slug)) continue;
      for (const id of idsIn(key)) if (!owners.has(baseId(id))) owners.set(baseId(id), slug);
    }
  } catch {
    // Storage is blocked: nothing to match
  }
  return owners;
}

/**
 * /ilerleme and the home page: matches the remaining legacy ids to the courses that hold the same question in their
 * own records. Returns how many entries moved.
 */
export function resolveFromRecords(): number {
  const legacy = read(LEGACY_PROGRESS_KEY);
  if (Object.keys(legacy).length === 0) return 0;
  const owners = ownersFromRecords();
  const byCourse = new Map<string, Set<string>>();
  for (const id of Object.keys(legacy)) {
    const slug = owners.get(baseId(id));
    if (slug) byCourse.set(slug, (byCourse.get(slug) ?? new Set()).add(id));
  }
  let rest = legacy;
  let total = 0;
  for (const [slug, ids] of byCourse) {
    const key = `quiz-progress-${slug}`;
    const result = moveEntries(rest, read(key), ids);
    if (result.moved === 0) continue;
    if (!depoYaz(key, JSON.stringify(result.target))) continue;
    rest = result.legacy;
    total += result.moved;
  }
  if (total > 0) writeLegacy(rest);
  return total;
}
