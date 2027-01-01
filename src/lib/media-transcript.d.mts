import type { Chapter } from "./ders-medyasi";
export function timedTranscriptRows(rows: unknown, duration: number, endTolerance?: number): Chapter[] | undefined;
export function projectionSha(rows: Chapter[]): Promise<string>;
export function ownedAudioTranscript(raw: unknown, scope: string, media: unknown): Promise<Chapter[] | undefined>;
export function scopedPublicAudioSource(scope: string, source: unknown): boolean;
