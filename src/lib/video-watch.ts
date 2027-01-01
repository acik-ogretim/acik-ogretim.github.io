import { z } from "zod";
import { escape } from "he";
import raw from "../data/youtube-videolar.json";
import { courseMedia } from "./ders-medyasi";
import { katalog } from "./site-haritasi";
import { mutlakUrl } from "./seo";
import { calismaOdalari } from "./calisma-odasi/odalar";

const Id = z.string().regex(/^[\w-]{11}$/u);
export const VideoMetadata = z.object({
  name: z.string().trim().min(1),
  uploadDate: z.iso.datetime(),
  duration: z.string().regex(/^PT(?=\d)(?:\d+H)?(?:\d+M)?(?:\d+S)?$/u),
  thumbnailUrl: z.url(),
  description: z.string().trim().min(1).max(850),
  keywords: z.array(z.string().trim().min(1)).min(1).optional(),
});
export type VideoMetadata = z.infer<typeof VideoMetadata>;
export type WatchVideo = VideoMetadata & { id: string; path: string; coursePath: string; courseName: string; universityName: string; roomPath?: string };
export const videoPath = (id: string) => `/video/${id}/`;
export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}`;

export function exactVideoMetadata(id: string, data: unknown): VideoMetadata | undefined {
  if (!Id.safeParse(id).success) return;
  const parsed = VideoMetadata.safeParse(data);
  if (parsed.success && parsed.data.thumbnailUrl.startsWith(`https://i.ytimg.com/vi/${id}/`)) return parsed.data;
}

let cache: Promise<Map<string, WatchVideo>> | undefined;
/** Canonical course pages and exact channel IDs share the same index; never duplicate videos across routes. */
export function watchVideos(): Promise<Map<string, WatchVideo>> {
  return cache ??= buildWatchVideos();
}
async function buildWatchVideos() {
  const meta = (raw as unknown as {videoMeta?: Record<string, unknown>}).videoMeta ?? {};
  const rooms = await calismaOdalari();
  const found = new Map<string, WatchVideo>();
  for (const university of await katalog()) for (const course of university.dersler) {
    const {uni, bolum, ders, yol} = course;
    for (const v of courseMedia(uni.id, ders.id, {department: bolum.id, code: ders.code}).videos) {
      if (!v.id || found.has(v.id)) continue;
      const verified = exactVideoMetadata(v.id, meta[v.id]);
      if (!verified) continue;
      const roomPath = rooms.get(`${uni.id}/${ders.id}`);
      found.set(v.id, {...verified, id:v.id, path: videoPath(v.id), coursePath: yol, courseName: ders.name, universityName: uni.shortName, ...(roomPath ? {roomPath} : {})});
    }
  }
  return found;
}

export function videoSitemapXml(site: URL | string | undefined, videos: Iterable<WatchVideo>): string {
  const nodes = [...videos].map(v => `  <url><loc>${escape(mutlakUrl(site, v.path))}</loc><video:video><video:thumbnail_loc>${escape(v.thumbnailUrl)}</video:thumbnail_loc><video:title>${escape(v.name)}</video:title><video:description>${escape(v.description)}</video:description><video:player_loc>${escape(embedUrl(v.id))}</video:player_loc><video:publication_date>${escape(v.uploadDate)}</video:publication_date></video:video></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${nodes.join("\n")}\n</urlset>\n`;
}
