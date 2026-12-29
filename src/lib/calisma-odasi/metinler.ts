import catalog from "../../data/calisma-odasi-metinler.json";

export type StudyRoomStrings = typeof catalog;
export type UnitSectionId = keyof typeof catalog.sections;

export const UNIT_SECTION_IDS: readonly UnitSectionId[] = [
  "anlatim",
  "ozet",
  "kavramlar",
  "dokum",
  "sorular",
] as const;
export const STUDY_ROOM_STRINGS: StudyRoomStrings = catalog;
