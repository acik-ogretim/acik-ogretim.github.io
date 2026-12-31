import { createHash } from "node:crypto";
import { questionSchema } from "./schemas.ts";

export const SORU_SAYIM_SURUMU = 1;
const norm = (s:string) => s.normalize("NFC").replace(/\s+/g," ").trim();
const visible = (s:string) => /<(?:img|svg|math)\b/i.test(s) || Boolean(s.replace(/<[^>]*>|&(?:nbsp|#160|#xA0);/gi,"").trim());
export function countQuestionBank(rows: readonly unknown[], accepted?: (fingerprint:string) => void) {
  const ids=new Map<string,string>(), contents=new Map<string,string>();
  let valid=0, invalid=0, duplicateId=0, duplicateContent=0, conflictingId=0, conflictingAnswer=0;
  for(const raw of rows) {
    if(!raw || typeof raw!=="object" || !("id" in raw) ||
       !["string","number"].includes(typeof raw.id) || !String(raw.id).trim()) {invalid++;continue}
    const parsed=questionSchema.safeParse(raw);
    if(!parsed.success) {invalid++;continue}
    const q=parsed.data;
    const answer=q.options.find(o=>o.key===q.correctAnswer);
    if(!visible(q.text) || q.options.filter(o=>visible(o.text)).length<2 ||
       new Set(q.options.map(o=>o.key)).size!==q.options.length || !answer || !visible(answer.text)) {invalid++;continue}
    // Same exact question and answer options even if option order is permuted; not a fuzzy paraphrase match.
    const content=createHash("sha256").update(JSON.stringify([norm(q.text),q.options.map(o=>norm(o.text)).sort()])).digest("hex");
    const answerText=norm(answer.text);
    if(ids.has(q.id)) {duplicateId++;if(ids.get(q.id)!==content)conflictingId++;continue}
    ids.set(q.id,content);
    if(contents.has(content)) {duplicateContent++;if(contents.get(content)!==answerText)conflictingAnswer++;continue}
    contents.set(content,answerText);
    accepted?.(createHash("sha256").update(content).update("\0").update(answerText).digest("hex"));
    valid++;
  }
  return {valid,invalid,duplicateId,duplicateContent,conflictingId,conflictingAnswer,raw:rows.length};
}
