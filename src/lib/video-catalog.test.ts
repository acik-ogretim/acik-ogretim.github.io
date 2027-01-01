import { describe, expect, it } from "vitest";
import catalog from "../data/youtube-videolar.json";

describe("video kataloğu bütünlüğü", () => {
  it("yayındaki her video için tek bir doğrulanmış SEO kaydı bulunur", () => {
    const ids = new Set<string>();
    for (const videos of Object.values(catalog.dersler)) {
      for (const video of videos) {
        const id = /(?:youtu\.be\/|[?&]v=|\/embed\/)([\w-]{11})/.exec(video.url)?.[1];
        if (id) ids.add(id);
      }
    }
    expect(ids.size).toBeGreaterThan(0);
    const metadata = catalog.videoMeta;
    expect(metadata).toBeDefined();
    expect(Object.keys(metadata).sort()).toEqual([...ids].sort());
    for (const row of Object.values(metadata)) {
      expect(row.name).toBeTruthy();
      expect(row.uploadDate).toBeTruthy();
      expect(row.duration).toBeTruthy();
      expect(row.thumbnailUrl).toBeTruthy();
    }
  });
});
