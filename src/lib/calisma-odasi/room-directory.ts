import type { RoomManifestSummary } from "./odalar";

export type RoomCard = {
  uniId: string; university: string; programId: string; program: string; degree: string; variant?: string;
  courseId: string; courseName: string; code?: string; semester?: number; additionalPrograms: number;
  path: string; video: number; audio: number; topics: number;
};
type ProgramGroup = {id: string; name: string; degree: string; rooms: RoomCard[]};
type UniversityGroup = {id: string; name: string; programs: ProgramGroup[]; count: number};

/** Counts actual distinct assets, not all media under the video label. */
export function roomAssetCounts(p: RoomManifestSummary) {
  if (!p.medyalar) return {video:p.videolar?.length ?? (p.video ? 1 : 0),audio:0,topics:p.konuSayisi ?? p.konular?.length ?? 0};
  const videos = new Set<string>(), audios = new Set<string>();
  p.medyalar.forEach((media,index) => {
    if (media.tur === "youtube" || media.tur === "video") videos.add(media.kaynak ?? media.id ?? String(index));
    if (media.tur === "ses") audios.add(media.kaynak ?? media.id ?? String(index));
  });
  return {video:videos.size,audio:audios.size,topics:p.konuSayisi ?? p.konular?.length ?? 0};
}

/** One canonical room per university/course, with actual program-family identity supplied by the catalog. */
export function groupRoomCards(cards: readonly RoomCard[]): UniversityGroup[] {
  const universities = new Map<string, UniversityGroup>();
  const seen = new Set<string>();
  for (const card of cards) {
    const key = `${card.uniId}/${card.courseId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let uni = universities.get(card.uniId);
    if (!uni) {
      uni = {id:card.uniId,name:card.university,programs:[],count:0};
      universities.set(card.uniId,uni);
    }
    let program = uni.programs.find(p => p.id === card.programId);
    if (!program) {
      program = {id:card.programId,name:card.program,degree:card.degree,rooms:[]};
      uni.programs.push(program);
    }
    program.rooms.push(card); uni.count++;
  }
  return [...universities.values()].sort((a,b) => a.name.localeCompare(b.name,"tr")).map(uni => ({
    ...uni,
    programs:uni.programs.sort((a,b) => Number(b.id === "ortak") - Number(a.id === "ortak") || a.name.localeCompare(b.name,"tr")).map(p => ({
      ...p,
      rooms:p.rooms.sort((a,b) => (a.semester ?? 0) - (b.semester ?? 0) || a.courseName.localeCompare(b.courseName,"tr")),
    })),
  }));
}
