import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { calismaPaketPointer } from "./paket-pointer";
import type { CalismaManifesti } from "./sema";

const base = "/calisma/auzef/okul-oncesi-donemde-duyu-egitimi";
const unit = { no: 1, adres: `${base}/unite-01.json`, kod: "01", baslik: "Giriş", boyut: 12, sure: null, videoId: null, konular: [], konuBasliklari: [], soruSayisi: 0 };
const room = { uni: "auzef", ders: "okul-oncesi-donemde-duyu-egitimi", uniteler: [unit] };

describe("compact legacy study-room discovery response", () => {
  it("only contains canonical manifest and unit links, never raw private or media body", () => {
    const raw = { ...room, metin: "private book body", konular: [{ html: "private HTML" }], medyalar: [{ satirlar: ["private line"] }], uniteler: [{ ...unit, metin: "private unit body" }] };
    const pointer = calismaPaketPointer(raw);
    expect(pointer).toEqual({ v: 2, kind: "calisma-manifest-pointer", uni: room.uni, ders: room.ders, manifest: `${base}/manifest.json`, uniteler: [{ no: 1, adres: unit.adres }] });
    expect(JSON.stringify(pointer)).not.toContain("private");
  });
  it.each(["okul-oncesi-donemde-duyu-egitimi", "cocuklukta-yabanci-dil-olarak-turkce-ogretimi"])("points to protected public room %s and existing unit paths", (ders) => {
    const roomBase = `/calisma/auzef/${ders}`;
    const manifest = JSON.parse(readFileSync(`public${roomBase}/manifest.json`, "utf8")) as CalismaManifesti;
    const pointer = calismaPaketPointer(manifest);
    expect(pointer.manifest).toBe(`${roomBase}/manifest.json`);
    expect(pointer.uniteler).toEqual(manifest.uniteler.map(({ no, adres }) => ({ no, adres })));
    for (const { adres } of pointer.uniteler) {
      const data = JSON.parse(readFileSync(`public${adres}`, "utf8"));
      expect(data.konular.every((topic: Record<string, unknown>) => !("metin" in topic) && !("html" in topic))).toBe(true);
    }
  });
  it("rejects path traversal or a non-canonical unit address", () => {
    expect(() => calismaPaketPointer({ ...room, ders: "../private" })).toThrow();
    expect(() => calismaPaketPointer({ ...room, uniteler: [{ ...unit, adres: "/other/private.json" }] })).toThrow();
  });
});
