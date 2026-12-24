import { expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ManifestSemasi, PaketSemasi, UnitePaketiSemasi } from "../../src/lib/calisma-odasi/sema";
const root = resolve("src/data/calisma-odasi");
const publicRoot = resolve("public/calisma");

it("validates every published study room against the player schema and unit manifests", { timeout: 20000 }, () => {
  for (const file of readdirSync(root).filter((f) => f.endsWith(".json"))) {
    const parsed = JSON.parse(readFileSync(resolve(root, file), "utf8"));
    const result = PaketSemasi.safeParse(parsed);
    expect(
      result.success,
      `${file}: ${result.success ? "" : result.error.message}`,
    ).toBe(true);
    if (!result.success) continue;
    const p = result.data;
    const manifestPath = join(publicRoot, p.uni, p.ders, "manifest.json");
    expect(existsSync(manifestPath), `${manifestPath} missing`).toBe(true);
    const mRes = ManifestSemasi.safeParse(JSON.parse(readFileSync(manifestPath, "utf8")));
    expect(mRes.success, `${manifestPath}: ${mRes.success ? "" : mRes.error.message}`).toBe(true);
    if (!mRes.success) continue;
    for (const u of mRes.data.uniteler) {
      const uPath = join(publicRoot, p.uni, p.ders, `unite-${u.kod}.json`);
      expect(existsSync(uPath), `${uPath} missing`).toBe(true);
      const uRes = UnitePaketiSemasi.safeParse(JSON.parse(readFileSync(uPath, "utf8")));
      expect(uRes.success, `${uPath}: ${uRes.success ? "" : uRes.error.message}`).toBe(true);
    }
  }
});

it("keeps the withdrawn Anne Baba Eğitimi video out of the source room and every published unit", () => {
  const courseDir = join(publicRoot, "auzef", "anne-baba-egitimi");
  const room = PaketSemasi.parse(JSON.parse(readFileSync(join(root, "auzef--anne-baba-egitimi.json"), "utf8")));
  const manifest = ManifestSemasi.parse(JSON.parse(readFileSync(join(courseDir, "manifest.json"), "utf8")));
  const remainingIds = room.medyalar.map((m) => m.kaynak);
  expect(remainingIds).not.toContain("dNzbBi79gQg");
  expect(remainingIds).toEqual(expect.arrayContaining(["0xcH9m9GsTY", "dbAnXpA7MP0"]));
  expect(manifest.medyalar.map((m) => m.kaynak)).toEqual(remainingIds);
  expect(manifest.uniteler).toHaveLength(10);
  for (const unit of manifest.uniteler) {
    expect(unit.videoId).not.toBe("dNzbBi79gQg");
    const data = UnitePaketiSemasi.parse(JSON.parse(readFileSync(join(courseDir, `unite-${unit.kod}.json`), "utf8")));
    expect(data.medyalar.map((m) => m.kaynak)).not.toContain("dNzbBi79gQg");
    expect(data.sorular).toHaveLength(unit.soruSayisi);
  }
});
