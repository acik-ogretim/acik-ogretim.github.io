// One list of a course's media for the course page: the YouTube summaries (with chapters) from
// src/data/youtube-videolar.json plus the course contract in data/calisma-odasi-medya (extra YouTube ids,
// video and audio files on medya.zeki.website). The same YouTube video in both sources shows once.
// The data files keep their Turkish keys (quoted below); everything in code is English.
import { z } from "zod";
import { timedTranscriptRows, ownedAudioTranscript } from "./media-transcript.mjs";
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
  transcript?: Chapter[];
}
export interface AudioTrack {
  title: string;
  src: string;
  transcriptId?: string;
  transcript?: Chapter[];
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
const youtubeSchema = z.object({ kaynak: z.string().regex(/^[\w-]{11}$/), "baslik": z.string(), tur: z.literal("youtube"), bolumler: z.array(z.object({ saniye: z.number().nonnegative(), baslik: z.string() })).optional() });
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
      videos.push({ title: r.data["baslik"], url: `https://youtu.be/${r.data.kaynak}`, id: r.data.kaynak, ...(r.data.bolumler ? { chapters: r.data.bolumler.map((c) => ({sec: c.saniye, title: c.baslik})) } : {}) });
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

// Server-only lookup by actual sidecar name. No eager import or hand-maintained list.
const transcriptSources = import.meta.glob("../../data/calisma-odasi-medya/*/*.json", { import: "default" });
const transcriptCourseIds = new Set(Object.keys(transcriptSources).map(path => path.split("/").at(-2)));
export const hasTranscriptCandidate = (course: string): boolean => transcriptCourseIds.has(course);
const transcriptSchema = z.object({
  ders: z.string(), medya: z.string(), videoId: z.string(), sure: z.number().positive(),
  sahiplik: z.literal("birinci-taraf"), yayinaUygun: z.literal(true), konuEslemesi: z.literal("acik"),
  satirlar: z.array(z.object({ bas: z.number().nonnegative(), bit: z.number().positive(), metin: z.string().trim().min(1) })).min(1),
});
export function ownedTranscript(raw: unknown, scope: string, id: string): Chapter[] | undefined {
  const parsed = transcriptSchema.safeParse(raw);
  if (!parsed.success) return;
  const d = parsed.data;
  if (d.ders !== scope || d.videoId !== id || d.medya !== "youtube-" + id) return;
  return timedTranscriptRows(d.satirlar, d.sure);
}

const SOCIAL_WORK_SOCIOLOGY_DEPARTMENTS = new Set(["sosyal-hizmet", "sosyal-hizmetler"]);
const SOCIAL_WORK_SOCIOLOGY_EPISODES = new Set(["1CsJ2AeNWws", "WEfBq0Yt734"]);

export function courseMedia(uni: string, course: string, route?: { department: string; code?: string }): CourseMedia {
  const key = uni === "ataturk-aof" ? course : `${uni}--${course}`;
  const summaries = (raw.dersler as Record<string, unknown[]>)[`${uni}/${course}`] ?? [];
  const scope = `${uni}/${course}`;
  const legacy = (raw as { calismaDisi?: Record<string, string[]> }).calismaDisi;
  const excluded = new Set([...(yayinDisi as Record<string, string[]>)[scope] ?? [], ...(legacy?.[scope] ?? [])]);
  // Official ATA SOH1009 syllabus matches all 14 ordered units in Sosyolojiye Giriş.
  // Reuse only these two public exam videos and chapter markers; never copy source room/transcript tags.
  const aliasSummaries = uni === "ataturk-aof" && course === "sosyoloji" && route?.code === "SOH1009" &&
    SOCIAL_WORK_SOCIOLOGY_DEPARTMENTS.has(route.department)
    ? (() => {
        const source = "ataturk-aof/sosyolojiye-giris";
        const sourceExcluded = new Set([...(yayinDisi as Record<string, string[]>)[source] ?? [], ...(legacy?.[source] ?? [])]);
        const existing = new Set(summaries.flatMap((entry) => {
          const result = summarySchema.safeParse(entry);
          return result.success ? [result.data.id] : [];
        }));
        return ((raw.dersler as Record<string, unknown[]>)[source] ?? []).filter((entry) => {
          const result = summarySchema.safeParse(entry);
          const id = result.success ? result.data.id : undefined;
          return !!id && SOCIAL_WORK_SOCIOLOGY_EPISODES.has(id) && !sourceExcluded.has(id) && !existing.has(id);
        });
      })()
    : [];
  const merged = mergeMedia([...summaries, ...aliasSummaries], contracts[`../../data/calisma-odasi-medya/${key}.json`]);
  const videos = merged.videos.filter((v) => !v.id || !excluded.has(v.id));
  return { ...merged, videos, empty: videos.length + merged.audios.length === 0 };
}

/** Server-side, only actual published media of this course may expose a validated sidecar.
 * The room's same-slug files are not trusted without exact scoped ownership and duration checks.
 */
export async function courseMediaWithTranscripts(uni: string, course: string, route?: { department: string; code?: string }): Promise<CourseMedia> {
  const media = courseMedia(uni, course, route);
  const key = uni === "ataturk-aof" ? course : `${uni}--${course}`;
  const contract = contracts[`../../data/calisma-odasi-medya/${key}.json`] as { uni?: string; ders?: string; medyalar?: Array<{ tur?: string; id?: string; kaynak?: string; dokum?: string; dokumKaniti?: unknown }> } | undefined;
  const videos = await Promise.all(media.videos.map(async (v) => {
    if (!v.id || !/^[\w-]{11}$/.test(v.id)) return v;
    const base = `../../data/calisma-odasi-medya/${course}/youtube-${v.id}`;
    let loader = transcriptSources[`${base}.json`];
    // Legacy pointers are part of the existing exact course contract, never searched by title.
    if (!loader && contract?.uni === uni && contract?.ders === course) {
      const legacy = contract.medyalar?.filter(m => m.tur === "youtube" && m.kaynak === v.id && m.id === `youtube-${v.id}`) ?? [];
      if (legacy.length === 1 && legacy[0]!.dokum === `youtube-${v.id}-dokum.json`) loader = transcriptSources[`${base}-dokum.json`];
    }
    if (!loader) return v;
    const transcript = ownedTranscript(await loader(), `${uni}/${course}`, v.id);
    return transcript ? { ...v, transcript } : v;
  }));
  const audios = await Promise.all(media.audios.map(async a => {
    if (contract?.uni !== uni || contract?.ders !== course) return a;
    const candidates = (contract.medyalar ?? []).filter(m => m.tur === "ses" && m.kaynak === a.src && m.dokumKaniti);
    if (candidates.length !== 1) return a;
    const m = candidates[0]!;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(m.id ?? "")) return a;
    const loader = transcriptSources[`../../data/calisma-odasi-medya/${course}/${m.id}.json`];
    if (!loader) return a;
    const transcript = await ownedAudioTranscript(await loader(), `${uni}/${course}`, m);
    return transcript ? { ...a, transcriptId: `ses-${m.id}`, transcript } : a;
  }));
  return { ...media, videos, audios };
}
/** The exact same byte projection feeds the public route and offline package directory.
 * Only time point and spoken line, never raw sidecar metadata or unverified topic tags.
 */
export function transcriptFiles(media: CourseMedia): { mediaId: string; yol: string; metin: string }[] {
  const videos = media.videos.flatMap(v => v.id && v.transcript?.length
    ? [{ mediaId: `youtube-${v.id}`, yol: `medya/youtube-${v.id}.json`, metin: JSON.stringify(v.transcript) }]
    : []);
  const audios = media.audios.flatMap(a => a.transcriptId && a.transcript?.length
    ? [{ mediaId: a.transcriptId, yol: `medya/${a.transcriptId}.json`, metin: JSON.stringify(a.transcript) }]
    : []);
  return [...videos, ...audios];
}
