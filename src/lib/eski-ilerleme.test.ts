import { beforeEach, describe, expect, it, vi } from "vitest";
import { LEGACY_PROGRESS_KEY, claimForCourse, isLegacySlug, moveEntries, resolveFromRecords } from "./eski-ilerleme";

class MemoryStorage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  key(i: number): string | null {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

const read = (k: string): unknown => JSON.parse(localStorage.getItem(k) ?? "null");

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemoryStorage());
});

describe("moveEntries", () => {
  it("moves matching ids, keeps the rest, merges older results first and keeps the last two", () => {
    const r = moveEntries({ a: [false, true], b: [true] }, { a: [true, true] }, new Set(["a"]));
    expect(r.moved).toBe(1);
    expect(r.legacy).toEqual({ b: [true] });
    expect(r.target.a).toEqual([true, true]); // [false,true] then [true,true] -> last two
  });
});

describe("claimForCourse", () => {
  it("moves only this course's ids into its record and keeps the others in the legacy record", () => {
    localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify({ q1: [true], q2: [false], q9: [true] }));
    const next = claimForCourse({}, ["q1", "q2#2"]);
    expect(next).toEqual({ q1: [true], q2: [false] });
    expect(read(LEGACY_PROGRESS_KEY)).toEqual({ q9: [true] });
  });

  it("removes the legacy record when its last entry moved, and does nothing without one", () => {
    expect(claimForCourse({}, ["q1"])).toBeNull();
    localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify({ q1: [true] }));
    claimForCourse({}, ["q1"]);
    expect(localStorage.getItem(LEGACY_PROGRESS_KEY)).toBeNull();
  });

  it("returns null when no id of the course is in the legacy record", () => {
    localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify({ q9: [true] }));
    expect(claimForCourse({}, ["q1"])).toBeNull();
    expect(read(LEGACY_PROGRESS_KEY)).toEqual({ q9: [true] });
  });
});

describe("resolveFromRecords", () => {
  it("finds the owner of a legacy id in another course's progress or answer record", () => {
    localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify({ q1: [true], q2: [false, true], q3: [true] }));
    localStorage.setItem("quiz-progress-anadolu-aof-ders-a", JSON.stringify({ q1: [false] }));
    localStorage.setItem("cevaplar-auzef-ders-b", JSON.stringify({ q2: { secim: "A", dogru: true, zaman: 1 } }));
    expect(resolveFromRecords()).toBe(2);
    expect(read("quiz-progress-anadolu-aof-ders-a")).toEqual({ q1: [true, false] });
    expect(read("quiz-progress-auzef-ders-b")).toEqual({ q2: [false, true] });
    // q3 has no owner: it stays in the legacy record, nothing is deleted
    expect(read(LEGACY_PROGRESS_KEY)).toEqual({ q3: [true] });
  });

  it("leaves everything alone when nothing matches", () => {
    localStorage.setItem(LEGACY_PROGRESS_KEY, JSON.stringify({ q3: [true] }));
    expect(resolveFromRecords()).toBe(0);
    expect(read(LEGACY_PROGRESS_KEY)).toEqual({ q3: [true] });
  });
});

describe("isLegacySlug", () => {
  it("names the shared record only", () => {
    expect(isLegacySlug("default-course")).toBe(true);
    expect(isLegacySlug("anadolu-aof-ders-a")).toBe(false);
  });
});
