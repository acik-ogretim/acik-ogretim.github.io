import { describe, it, expect } from "vitest";
import { dereceAdi } from "./derece";
import { normalizeCatalogSearch } from "./search";
import universities from "../../data/universities.json";

describe("department search degree", () => {
  it("distinguishes all six Çocuk Gelişimi programs from the catalog", () => {
    const rows = universities.flatMap(u => (u.departments ?? []).filter(d => d.name.startsWith("Çocuk Gelişimi")).map(d => ({
      key: u.id + "/" + d.id, degree: dereceAdi(d.degree), searchable: normalizeCatalogSearch([d.name,u.shortName,dereceAdi(d.degree)].join(" "))
    })));
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map(r => r.key)).size).toBe(6);
    expect(rows.filter(r => r.degree === "Ön Lisans")).toHaveLength(4);
    expect(rows.filter(r => r.degree === "Lisans")).toHaveLength(2);
    expect(rows.filter(r => r.searchable.includes(normalizeCatalogSearch("Ön Lisans")))).toHaveLength(4);
  });
});
