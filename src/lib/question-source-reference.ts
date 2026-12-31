import { z } from "zod";
export const bookReferenceSchema = z.object({ unit: z.number().int().positive(), lineStart: z.number().int().positive(), lineEnd: z.number().int().positive(), topic: z.string().optional() }).refine(r => r.lineEnd >= r.lineStart);
export type BookReference = z.infer<typeof bookReferenceSchema>;
export const bookReferenceLabel = (r: BookReference) => "Kitap · Ünite " + r.unit + (r.topic ? " · Konu " + r.topic : "") + " · Satır " + r.lineStart + (r.lineEnd === r.lineStart ? "" : "–" + r.lineEnd);
