import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { refreshInventoryVideos } from "../durum-uret.mjs";
import { mergeVideo, videoId } from "../medya-bagla.mjs";
describe("published media connections", () => {
  it("recognizes existing ids and rejects invalid sources", () => {
    expect(videoId("https://youtu.be/wjR5nBMs6Jo")).toBe("wjR5nBMs6Jo");
    expect(videoId("https://youtu.be/invalid")).toBeNull();
    expect(() => mergeVideo([], { url: "bad", baslik: "Özet" })).toThrow();
  });
  it("keeps an existing video and its transcript when reconnecting", () => {
    const media = [
      {
        tur: "youtube",
        kaynak: "wjR5nBMs6Jo",
        satirlar: [{ m: "Mevcut döküm" }],
      },
    ];
    expect(
      mergeVideo(media, {
        url: "https://youtu.be/wjR5nBMs6Jo",
        baslik: "Özet",
      }),
    ).toBe(media);
    expect(
      mergeVideo([], { url: "https://youtu.be/wjR5nBMs6Jo", baslik: "Özet" }),
    ).toHaveLength(1);
  });
  it("replaces a retired video in the inventory without recomputing unrelated rows", () => {
    const root = mkdtempSync(join(tmpdir(), "inventory-videos-"));
    try {
      const selected = {
        id: "anadolu-aof/turk-dili-i",
        university: "anadolu-aof",
        course: "turk-dili-i",
        videos: [{ url: "https://youtu.be/B_rlU__QXXU", long: false }],
        metrics: { audio: { status: "var", count: 4, total: 4 } },
      };
      const other = { id: "auzef/turk-dili-i", videos: [], metrics: {} };
      const source = {
        rows: [selected, other],
        generated: "2026-12-04T00:00:00Z",
      };
      mkdirSync(join(root, "src/data"), { recursive: true });
      writeFileSync(
        join(root, "src/data/youtube-videolar.json"),
        JSON.stringify({
          dersler: {
            [selected.id]: [
              { baslik: "Vize özeti", url: "https://youtu.be/F-HSY1uzhBc" },
              { baslik: "Eski final", url: "https://youtu.be/B_rlU__QXXU" },
            ],
          },
        }),
      );
      // The regenerated catalogue no longer contains the old inline exclusions.
      writeFileSync(join(root, "src/data/youtube-yayin-disi.json"), JSON.stringify({ [selected.id]: ["B_rlU__QXXU"] }));
      const result = refreshInventoryVideos(root, source, [selected.id]);
      expect(result.rows[0].videos).toEqual([
        { url: "https://youtu.be/F-HSY1uzhBc", long: false },
      ]);
      expect(result.rows[0].metrics.audio).toEqual(selected.metrics.audio);
      expect(result.rows[0].metrics.shortVideo.count).toBe(1);
      expect(result.rows[1]).toBe(other);
      expect(result.generated).toBe(source.generated);
      expect(() =>
        refreshInventoryVideos(root, source, ["missing/course"]),
      ).toThrow("missing/course");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
