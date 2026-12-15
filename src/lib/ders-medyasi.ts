// One list of a course's media for the course page: the YouTube summaries (with chapters) from
// src/data/youtube-videolar.json plus the course contract in data/calisma-odasi-medya (extra YouTube ids,
// video and audio files on medya.zeki.website). The same YouTube video in both sources shows once.
// The data files keep their Turkish keys (quoted below); everything in code is English.
import { z } from "zod";
import raw from "../data/youtube-videolar.json";
import yayinDisi from "../data/youtube-yayin-disi.json";

export interface Chapter {
  sec: number;
  title: string;
}
export interface Video {
  title: string;
  url: string;
  /** YouTube video id when the video is on YouTube (thumbnail and chapters need it). */
  id?: string;
  playlist?: string;
  chapters?: Chapter[];
}
export interface AudioTrack {
  title: string;
  src: string;
}
export interface CourseMedia {
  videos: Video[];
  audios: AudioTrack[];
  channel: string;
  empty: boolean;
}

const MEDIA_HOST = "https://medya.zeki.website/";

const summarySchema = z
  .object({
    "baslik": z.string(),
    url: z.string(),
    liste: z.string().nullish(),
    bolumler: z.array(z.object({ sn: z.number(), "baslik": z.string() })).optional(),
  })
  .transform(
    ({ "baslik": title, url, liste, bolumler }): Video => ({
      title,
      url,
      id: youtubeId(url),
      playlist: liste ?? undefined,
      chapters: bolumler?.map(({ sn, "baslik": chapterTitle }) => ({ sec: sn, title: chapterTitle })),
    }),
  );
const fileSchema = z.object({
  kaynak: z.string().url().refine((u) => u.startsWith(MEDIA_HOST)),
  "baslik": z.string(),
  tur: z.enum(["ses", "video"]),
});
const youtubeSchema = z.object({ kaynak: z.string().regex(/^[\w-]{11}$/), "baslik": z.string(), tur: z.literal("youtube") });
const contractSchema = z.object({
  medyalar: z.array(z.unknown()).default([]),
  dosyalar: z.array(z.unknown()).default([]),
});

export function youtubeId(url: string): string {
  return url.split("?")[0]!.split("/").pop() ?? "";
}

/** Pure merge of the two sources; `contract` is the raw contract file (or undefined). */
export function mergeMedia(summaries: unknown[], contract: unknown): CourseMedia {
  const videos: Video[] = summaries.flatMap((s) => {
    const r = summarySchema.safeParse(s);
    return r.success ? [r.data] : [];
  });
  const audios: AudioTrack[] = [];
  const seen = new Set(videos.map((v) => v.id));
  const parsed = contractSchema.safeParse(contract);
  if (parsed.success) {
    for (const item of parsed.data.medyalar) {
      const r = youtubeSchema.safeParse(item);
      if (!r.success || seen.has(r.data.kaynak)) continue;
      seen.add(r.data.kaynak);
      videos.push({ title: r.data["baslik"], url: `https://youtu.be/${r.data.kaynak}`, id: r.data.kaynak });
    }
    for (const item of [...parsed.data.medyalar, ...parsed.data.dosyalar]) {
      const r = fileSchema.safeParse(item);
      if (!r.success) continue;
      const f = r.data;
      if (f.tur === "ses") {
        if (!audios.some((a) => a.src === f.kaynak)) audios.push({ title: f["baslik"], src: f.kaynak });
      } else if (!videos.some((v) => v.url === f.kaynak)) {
        videos.push({ title: f["baslik"], url: f.kaynak });
      }
    }
  }
  return { videos, audios, channel: raw.kanal, empty: videos.length + audios.length === 0 };
}

const contracts = import.meta.glob("../../data/calisma-odasi-medya/*.json", { eager: true, import: "default" });

export function courseMedia(uni: string, course: string): CourseMedia {
  const key = uni === "ataturk-aof" ? course : `${uni}--${course}`;
  const summaries = (raw.dersler as Record<string, unknown[]>)[`${uni}/${course}`] ?? [];
  const scope = `${uni}/${course}`;
  const legacy = (raw as { calismaDisi?: Record<string, string[]> }).calismaDisi;
  const excluded = new Set([...(yayinDisi as Record<string, string[]>)[scope] ?? [], ...(legacy?.[scope] ?? [])]);
  const merged = mergeMedia(summaries, contracts[`../../data/calisma-odasi-medya/${key}.json`]);
  const videos = merged.videos.filter((v) => !v.id || !excluded.has(v.id));
  return { ...merged, videos, empty: videos.length + merged.audios.length === 0 };
}
