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
  transcript?: Chapter[];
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

const transcriptSources = import.meta.glob([
  "../../data/calisma-odasi-medya/sosyal-hizmet-bilimine-giris/youtube-JTEzQ7ke1cI.json",
  "../../data/calisma-odasi-medya/sosyal-hizmet-bilimine-giris/youtube-cfO0B0mXRno.json",
  "../../data/calisma-odasi-medya/oyun-ve-oyun-terapisi/youtube-eqnURHyGRWo.json",
  "../../data/calisma-odasi-medya/kamu-yonetimi/youtube-sTfYZ1QXpbg.json",
  "../../data/calisma-odasi-medya/iletisime-giris/youtube-tSGjfpnvTTk.json",
  "../../data/calisma-odasi-medya/temel-sanat-ve-tasarim-egitimi/youtube-d25gCGnQd0I.json",
  "../../data/calisma-odasi-medya/mitoloji-ve-din/youtube-vk6I1Xd4lxs.json",
  "../../data/calisma-odasi-medya/gorsel-iletisim-ve-kuramlari/youtube-VCQMWEdCknI.json",
  "../../data/calisma-odasi-medya/hareketli-grafik-tasarimi/youtube-LjSBAb2F5XU.json",
  "../../data/calisma-odasi-medya/posthumanist-tasarim-yaklasimlari/youtube-of2H64q3g3I.json",
  "../../data/calisma-odasi-medya/genel-sanat-tarihi/youtube-CLJDPFRhhIE.json",
  "../../data/calisma-odasi-medya/temel-tasarim-i/youtube-adzTeuwwMjo.json",
  "../../data/calisma-odasi-medya/grafik-tasarim-i/youtube-IQxqtHS9ApY.json",
  "../../data/calisma-odasi-medya/reklam-analizleri/youtube-KA6oX9h2kCA.json",
  "../../data/calisma-odasi-medya/sayisal-fotograf/youtube-aTzJ1UCMvdI.json",
  "../../data/calisma-odasi-medya/tipografi/youtube-8Ct4IGM6iYQ.json",
  "../../data/calisma-odasi-medya/web-tasariminin-temelleri/youtube-qYlf-SDc4uU.json",
  "../../data/calisma-odasi-medya/gorsel-kimlik-ve-marka-tasarimi/youtube-kvDyJKKdd1M.json",
  "../../data/calisma-odasi-medya/illustrasyon/youtube-1TQfwfZVxAE.json",
  "../../data/calisma-odasi-medya/modern-felsefe-i/youtube-1250L9CD2Fg.json",
  "../../data/calisma-odasi-medya/programlama-temelleri/youtube-UNd3pY-DVnE.json",
  "../../data/calisma-odasi-medya/bilim-felsefesi-fel103u/youtube-oU841sgrcfA.json",
  "../../data/calisma-odasi-medya/tarih-felsefesi-i/youtube-PmzMwee1iNI.json",
], { eager: true, import: "default" });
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
  const tolerance = Math.min(30, Math.max(3, d.sure * 0.05));
  if (d.satirlar[0]!.bas > tolerance || d.satirlar.at(-1)!.bit < d.sure - tolerance ||
      d.satirlar.some((r, i) => r.bit <= r.bas || r.bit > d.sure + 2 || (i > 0 && r.bas < d.satirlar[i - 1]!.bas))) return;
  return d.satirlar.map((r) => ({sec: r.bas, title: r.metin}));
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
  const videos = merged.videos.filter((v) => !v.id || !excluded.has(v.id)).map((v) => {
    if (!v.id) return v;
    const key = "../../data/calisma-odasi-medya/" + course + "/youtube-" + v.id + ".json";
    const transcript = ownedTranscript(transcriptSources[key], scope, v.id);
    return transcript ? { ...v, transcript } : v;
  });
  return { ...merged, videos, empty: videos.length + merged.audios.length === 0 };
}
