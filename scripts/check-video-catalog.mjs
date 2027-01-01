import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const text = (value) => typeof value === "string" && value.trim().length > 0;
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

export function youtubeId(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split("/").filter(Boolean);
    const id = host === "youtu.be" && parts.length === 1
      ? parts[0]
      : ["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com", "youtube-nocookie.com"].includes(host)
        ? url.pathname === "/watch"
          ? url.searchParams.get("v")
          : ["embed", "shorts", "live"].includes(parts[0]) && parts.length === 2 ? parts[1] : null
        : null;
    return VIDEO_ID.test(id ?? "") ? id : null;
  } catch {
    return null;
  }
}

function validDuration(value) {
  if (typeof value !== "string") return false;
  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value);
  return Boolean(match && match.slice(1).some((part) => Number(part) > 0));
}
function validThumbnail(value, id) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["i.ytimg.com", "img.youtube.com"].includes(url.hostname) &&
      ["vi", "vi_webp"].includes(url.pathname.split("/")[1]) &&
      url.pathname.split("/")[2] === id && text(url.pathname.split("/")[3]);
  } catch {
    return false;
  }
}

export function validateVideoCatalog(catalog) {
  const errors = [];
  const ids = new Set();
  if (!record(catalog?.dersler)) return { ok: false, ids: 0, metadata: 0, errors: ["dersler: object required"] };
  for (const [course, videos] of Object.entries(catalog.dersler)) {
    if (!Array.isArray(videos)) {
      errors.push(`dersler.${course}: array required`);
      continue;
    }
    for (const [index, video] of videos.entries()) {
      const id = youtubeId(video?.url);
      if (!id) errors.push(`dersler.${course}[${index}]: invalid YouTube video URL`);
      else ids.add(id);
    }
  }
  if (ids.size === 0) errors.push("dersler: no valid published video IDs");
  const metadata = record(catalog.videoMeta) ? catalog.videoMeta : {};
  if (!record(catalog.videoMeta)) errors.push("videoMeta: object required");
  for (const id of ids) {
    if (!Object.hasOwn(metadata, id)) errors.push(`videoMeta.${id}: missing`);
  }
  for (const [id, meta] of Object.entries(metadata)) {
    if (!ids.has(id)) errors.push(`videoMeta.${id}: not in published video catalog`);
    if (!record(meta)) {
      errors.push(`videoMeta.${id}: object required`);
      continue;
    }
    for (const field of ["name", "description"]) if (!text(meta[field])) errors.push(`videoMeta.${id}.${field}: non-empty text required`);
    if (!text(meta.uploadDate) || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(meta.uploadDate) || !Number.isFinite(Date.parse(meta.uploadDate))) {
      errors.push(`videoMeta.${id}.uploadDate: valid ISO date required`);
    }
    if (!validDuration(meta.duration)) errors.push(`videoMeta.${id}.duration: positive ISO-8601 duration required`);
    if (!validThumbnail(meta.thumbnailUrl, id)) errors.push(`videoMeta.${id}.thumbnailUrl: HTTPS YouTube thumbnail for same video required`);
  }
  return { ok: errors.length === 0, ids: ids.size, metadata: Object.keys(metadata).length, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = process.argv[2] ?? new URL("../src/data/youtube-videolar.json", import.meta.url);
  let result;
  try {
    result = validateVideoCatalog(JSON.parse(readFileSync(source, "utf8")));
  } catch (error) {
    console.error(`Video katalog kapısı: ${error.message}`);
    process.exitCode = 1;
  }
  if (result) {
    console.log(`Video katalog kapısı: ${result.ids} video, ${result.metadata} metadata, ${result.errors.length} hata`);
    if (!result.ok) {
      for (const error of result.errors.slice(0, 12)) console.error(error);
      if (result.errors.length > 12) console.error(`... ${result.errors.length - 12} ek hata`);
      process.exitCode = 1;
    }
  }
}
