import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("rejects stale topics and undocumented audio without blocking a text-only room", () => {
  const root = mkdtempSync(join(tmpdir(), "calisma-kitap-"));
  try {
    const dir = join(root, "room");
    mkdirSync(dir);
    const write = (path: string, doc: unknown) => writeFileSync(path, JSON.stringify(doc));
    const catalogue = join(root, "bir-ders.json");
    write(catalogue, { uniteler: [{ unite: 1, baslik: "Kitap", konular: [
      { no: "1.2", baslik: "İkinci" }, { no: "1.1", baslik: "Birinci" },
    ] }] });
    write(join(dir, "manifest.json"), { uni: "auzef", ders: "bir-ders", konuSayisi: 2, uniteler: [{ no: 1 }] });
    const body = "Bir öğrencinin gözlemine katılan kişiler birbirlerinden farklı sonuçlar bildirebilir. ".repeat(8);
    const media = { tur: "ses", unite: 1, kaynak: "https://medya.zeki.website/yenises.m4a", sure: 2,
      satirlar: [{ bas: 0, bit: 1, konu: "1.1" }, { bas: 1, bit: 2, konu: "1.2" }] };
    const unit = { uni: "auzef", ders: "bir-ders", unite: 1, baslik: "Kitap",
      kavramlar: [{ terim: "Gözlem" }], medyalar: [media],
      konular: [
        { no: "1.1", baslik: "Birinci", gorsel: "/gorsel/1.webp", metin: body, calisma: { ozet: body } },
        { no: "1.2", baslik: "İkinci", metin: body, calisma: { ozet: body } },
      ] };
    const save = () => write(join(dir, "unite-01.json"), unit);
    const run = (mode: string) => {
      const r = spawnSync(process.execPath, ["scripts/calisma-odasi-denetle.mjs", "--kitap-kapsam", catalogue, dir, mode], { encoding: "utf8" });
      expect(r.stdout.length, r.stderr).toBeGreaterThan(0);
      return [r.status, JSON.parse(r.stdout)] as const;
    };
    save();
    expect(run("ses")[0]).toBe(0);
    media.kaynak = "https://external.example/whatever.m4a";
    save();
    expect(run("ses")[0]).toBe(1);
    expect(run("metin")[0]).toBe(1);
    unit.medyalar = [];
    save();
    expect(run("metin")[0]).toBe(0);
    unit.medyalar = [media];
    media.kaynak = "https://medya.zeki.website/old.mp3";
    save();
    expect(run("ses")[0]).toBe(1);
    unit.konular[1].no = "1.3";
    save();
    expect(run("metin")[0]).toBe(1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
