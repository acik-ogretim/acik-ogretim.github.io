import { describe, expect, it } from "vitest";
import { countQuestionBank } from "./soru-sayimi.ts";
const q=(id:string,fields:Record<string,unknown>={})=>({id,text:"  Kavram nedir?  ",options:[{key:"A",text:"Bir"},{key:"B",text:"İki"}],correctAnswer:"A",source:"soru-bankasi",...fields});
describe("deduplicated valid question count",()=>{
 it("counts exact reordered content once but reports conflicting answer",()=>{
   const fingerprints:string[]=[];
   const result=countQuestionBank([q("1"),q("2",{text:"Kavram nedir?",options:[{key:"A",text:"İki"},{key:"B",text:"Bir"}],correctAnswer:"B"}),q("3",{correctAnswer:"B"})],x=>fingerprints.push(x));
   expect(result).toMatchObject({raw:3,valid:1,duplicateContent:2,conflictingAnswer:1});
   expect(fingerprints).toHaveLength(1);
 });
 it("keeps same id once and detects differing content",()=>{
   expect(countQuestionBank([q("1"),q("1",{text:"Başka soru?"})])).toMatchObject({valid:1,duplicateId:1,conflictingId:1});
 });
 it("excludes schema failures, empty/cancelled questions and unmatched answers",()=>{
   expect(countQuestionBank([q(""),q("1",{correctAnswer:""}),q("2",{correctAnswer:"E"}),q("3",{text:"<p>&nbsp;</p>"}),q("4",{options:[]}),q("5",{options:[{key:"A",text:"Bir"},{key:"A",text:"İki"}]})])).toMatchObject({valid:0,invalid:6});
 });
 it("retains image questions and valid practice sources; global fingerprint ignores course and question id but not answer",()=>{
   const a:string[]=[],b:string[]=[],c:string[]=[];
   expect(countQuestionBank([q("1",{text:'<img src="/soru.png" />',source:"deneme"})],x=>a.push(x)).valid).toBe(1);
   countQuestionBank([q("else",{text:'<img src="/soru.png" />',source:"cikmis-soru"})],x=>b.push(x));
   countQuestionBank([q("else",{text:'<img src="/soru.png" />',correctAnswer:"B"})],x=>c.push(x));
   expect(a).toEqual(b);
   expect(a).not.toEqual(c);
 });
})
