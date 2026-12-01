import { UNIT_SECTION_IDS, type UnitSectionId } from "./metinler";

export interface NetworkConnectionLike {
  saveData?: boolean;
  type?: string;
  effectiveType?: string;
}

export interface NavigatorWithConnection {
  connection?: NetworkConnectionLike;
}

/**
 * Bounded LRU cache that keeps at most `maxEntries` units in memory (default 2).
 * Accessing or inserting a unit marks it as most recently used; older units are evicted.
 */
export class UnitLruCache<T> {
  private readonly maxEntries: number;
  private readonly store = new Map<number, T>();

  constructor(maxEntries = 2) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get(unitNo: number): T | undefined {
    if (!this.store.has(unitNo)) return undefined;
    const val = this.store.get(unitNo)!;
    this.store.delete(unitNo);
    this.store.set(unitNo, val);
    return val;
  }

  set(unitNo: number, value: T): void {
    if (this.store.has(unitNo)) {
      this.store.delete(unitNo);
    }
    this.store.set(unitNo, value);
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  has(unitNo: number): boolean {
    return this.store.has(unitNo);
  }

  keys(): number[] {
    return [...this.store.keys()];
  }

  values(): T[] {
    return [...this.store.values()];
  }

  get size(): number {
    return this.store.size;
  }
}

/**
 * Prefetching the next unit in idle time is allowed only when the connection reports Wi-Fi
 * and data-saver mode (`saveData`) is off.
 */
export function canPrefetchNextUnit(nav?: NavigatorWithConnection): boolean {
  const n = nav ?? (typeof navigator !== "undefined" ? (navigator as unknown as NavigatorWithConnection) : undefined);
  const conn = n?.connection;
  if (!conn) return false;
  if (conn.saveData) return false;
  return conn.type === "wifi";
}

export interface UnitLocationState {
  unite: number;
  bolum: UnitSectionId;
}

export function isUnitSectionId(val: string | undefined | null): val is UnitSectionId {
  return Boolean(val && (UNIT_SECTION_IDS as readonly string[]).includes(val));
}

export function formatUnitHash(uniteNo: number, bolum: UnitSectionId = "anlatim"): string {
  const kod = String(uniteNo).padStart(2, "0");
  return `#unite-${kod}/${bolum}`;
}

export function parseUnitHash(hash: string, validUnits?: readonly number[]): UnitLocationState | null {
  const cleaned = hash.replace(/^#/, "").trim();
  const match = /^unite-(\d{1,3})(?:\/([a-z-]+))?$/i.exec(cleaned);
  if (!match) return null;
  const unite = Number.parseInt(match[1], 10);
  if (!Number.isFinite(unite) || unite < 1) return null;
  if (validUnits?.length && !validUnits.includes(unite)) return null;
  const rawSection = match[2]?.toLowerCase();
  const bolum: UnitSectionId = isUnitSectionId(rawSection) ? rawSection : "anlatim";
  return { unite, bolum };
}
