import { describe, expect, it } from "vitest";
import { inventoryCsv } from "./durum";
import { encodeInventory, decodeInventory } from "./durum-compact.mjs";
import { metric, examStats, inventory } from "../../scripts/durum-uret.mjs";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("inventory evidence", () => {
  it("keeps missing evidence, partial coverage and known zero distinct", () => {
    expect(metric(0, null, false)).toEqual({
      status: "veri yok",
      count: null,
      total: null,
    });
    expect(metric(7, 14).status).toBe("kısmi");
    expect(metric(14, 14).status).toBe("var");
    expect(metric(0, 14).status).toBe("yok");
  });
  it("counts past exams once and excludes practice questions and invented years", () => {
    const stats = examStats([
      { source: "deneme", year: "2026", explanation: "x" },
      {
        source: "cikmis-soru",
        explanation: "a",
        sinavlar: [
          { year: "2024-2025", examType: "vize" },
          { year: "2024-2025", examType: "final" },
        ],
      },
    ]);
    expect(stats).toEqual({
      count: 1,
      explained: 1,
      years: ["2024-2025"],
      midterm: 1,
      final: 1,
    });
  });
  it("keeps room-only supplemental units separate from official extracted book coverage", () => {
    const root = mkdtempSync(join(tmpdir(), "inventory-supplemental-"));
    const put = (path: string, data: unknown) => {
      const full = join(root, path);
      mkdirSync(full.slice(0, full.lastIndexOf("/")), { recursive: true });
      writeFileSync(full, JSON.stringify(data));
    };
    try {
      put("data/universities.json", [{id:"uni",shortName:"Uni",departments:[{id:"dept",name:"Dept"}]}]);
      put("data/courses/uni/dept.json", [{id:"course",name:"Course",unitCount:1}]);
      put("books/uni/course/kitap/icindekiler.json", {uniteler:[{no:1,baslik:"Official"}]});
      writeFileSync(join(root,"books/uni/course/kitap/unite-01.mdx"),"Text");
      put("src/data/calisma-odasi/uni--course.json", {uniteler:[{no:1,baslik:"Official"},{no:2,baslik:"Extra"}],konular:[{unite:2,baslik:"Extra",metin:"Supplement",anlatim:"Extra narration"}]});
      const output=inventory(root,join(root,"books"),join(root,"production"));
      expect(output.rows[0].metrics.book.count).toBe(1);
      expect(output.rows[0].metrics.text.count).toBe(0);
      expect(output.rows[0].units[1]).toMatchObject({supplemental:true,book:false,text:true});
      expect(decodeInventory(encodeInventory(output))).toEqual(output);
    } finally { rmSync(root,{recursive:true,force:true}); }
  });
  it("derives units from files without treating catalog unit titles as extracted books", () => {
    const root = mkdtempSync(join(tmpdir(), "inventory-"));
    const put = (path: string, data: unknown) => {
      const full = join(root, path);
      mkdirSync(full.slice(0, full.lastIndexOf("/")), { recursive: true });
      writeFileSync(full, JSON.stringify(data));
    };
    try {
      put("data/universities.json", [
        {
          id: "uni",
          shortName: "Üniversite",
          departments: [{ id: "dept", name: "Bölüm" }],
        },
      ]);
      put("data/courses/uni/dept.json", [
        { id: "course", name: "Ders", unitCount: 8 },
      ]);
      put("data/kitap-uniteleri/uni.json", { dersler: { course: ["Başlık"] } });
      put("data/calisma-odasi-medya/uni--course.json", {
        dosyalar: [
          {
            tur: "video",
            cesit: "kisa-ozet",
            kaynak: "https://medya.zeki.website/uni/course/video.mp4",
          },
        ],
      });
      const output = inventory(
        root,
        join(root, "missing-books"),
        join(root, "missing-production"),
      );
      expect(output.rows).toHaveLength(1);
      expect(decodeInventory(encodeInventory(output))).toEqual(output);
      const next = inventory(root, join(root, "missing-books"), join(root, "missing-production"), { courseIds: ["uni/course"], previous: output, generated: output.generated });
      expect(next).toEqual(output);
      expect(() => inventory(root, join(root, "missing-books"), join(root, "missing-production"), { courseIds: ["uni/missing"], previous: output })).toThrow();

      expect(output.rows[0].metrics.book.status).toBe("veri yok");
      expect(output.rows[0].expected).toBe(8);
      expect(output.rows[0].units).toEqual([]);
      expect(output.rows[0].examUrl).toBeNull();
      expect(output.rows[0].metrics.shortVideo.count).toBe(0);
      expect(output.rows[0].videos).toHaveLength(1);
      const csv = inventoryCsv([{ ...output.rows[0], universityName: "=1+1", name: 'Ders, "bir"' }]);
      expect(csv).toMatch(/^\uFEFF"Üniversite"/);
      expect(csv).toContain('\r\n"\'=1+1","Bölüm","Ders, ""bir"""');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
