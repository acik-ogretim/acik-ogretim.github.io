import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateVideoCatalog, youtubeId } from "../check-video-catalog.mjs";

const actual = JSON.parse(readFileSync(new URL("../../src/data/youtube-videolar.json", import.meta.url), "utf8"));
const firstId = Object.keys(actual.videoMeta)[0];

test("current published catalog has the exact metadata ID set without a fixed expected count", () => {
  const result = validateVideoCatalog(actual);
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.ids, Object.keys(actual.videoMeta).length);
});

test("whole videoMeta removal is red before build", () => {
  const { videoMeta: _removed, ...corrupted } = actual;
  const result = validateVideoCatalog(corrupted);
  assert.equal(result.ok, false);
  assert.equal(result.metadata, 0);
  assert.equal(result.errors.length, result.ids + 1);
});

test("one missing or stale metadata key is red even when counts match", () => {
  const metadata = { ...actual.videoMeta };
  const stale = "xXxXxXxXxXx";
  delete metadata[firstId];
  metadata[stale] = { ...actual.videoMeta[firstId], thumbnailUrl: `https://i.ytimg.com/vi/${stale}/hqdefault.jpg` };
  const result = validateVideoCatalog({ ...actual, videoMeta: metadata });
  assert.equal(result.ok, false);
  assert.equal(result.ids, result.metadata);
  assert.ok(result.errors.includes(`videoMeta.${firstId}: missing`));
  assert.ok(result.errors.includes(`videoMeta.${stale}: not in published video catalog`));
});

test("missing required SEO fields and wrong-video thumbnail are red", () => {
  const metadata = { ...actual.videoMeta, [firstId]: {
    ...actual.videoMeta[firstId], name: "", description: "", uploadDate: "not-a-date",
    duration: "PT0S", thumbnailUrl: "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg",
  } };
  const result = validateVideoCatalog({ ...actual, videoMeta: metadata });
  assert.equal(result.ok, false);
  for (const field of ["name", "description", "uploadDate", "duration", "thumbnailUrl"]) {
    assert.ok(result.errors.some((error) => error.startsWith(`videoMeta.${firstId}.${field}:`)));
  }
});

test("video ID parsing rejects spoof domains and extra ID characters", () => {
  assert.equal(youtubeId("https://youtu.be/abcdefghijk"), "abcdefghijk");
  assert.equal(youtubeId("https://www.youtube.com/watch?v=abcdefghijk"), "abcdefghijk");
  assert.equal(youtubeId("https://evil.example/watch?v=abcdefghijk"), null);
  assert.equal(youtubeId("https://youtu.be/abcdefghijkl"), null);
  assert.equal(youtubeId("https://youtu.be/abcdefghijk/other"), null);
});

test("new verified video can be added dynamically; duplicate reference does not require duplicate metadata", () => {
  const id = "newVideoID1";
  const video = { url: `https://youtu.be/${id}` };
  const metadata = {
    [id]: { name: "new lesson", uploadDate: "2026-12-31T10:00:00Z", duration: "PT30M", thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, description: "lesson description" },
  };
  const result = validateVideoCatalog({ dersler: { first: [video], second: [video] }, videoMeta: metadata });
  assert.deepEqual(result, { ok: true, ids: 1, metadata: 1, errors: [] });
});
