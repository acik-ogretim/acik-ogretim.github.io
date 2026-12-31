import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { planTranscriptImports, applyTranscriptImports } from "../lib/medya-dokum-aktar.mjs";
import { mergeVideo } from "../medya-bagla.mjs";
const ID="abcDEF01234", scope="auzef/ornek", chan="UCFSz4a3TQBJDacNCWhB6GTw";
const write=(p,d)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,JSON.stringify(d));};
const read=(p)=>JSON.parse(readFileSync(p));
function fixture(t) {
  const tmp=mkdtempSync(join(tmpdir(),"medya-dokum-test-")); t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const root=join(tmp,"portal"),prod=join(tmp,"uretim");
  const catalog=join(root,"src/data/youtube-videolar.json"),cache=join(prod,"data/yayin/youtube-katalog.json");
  const src="data/auzef/yayin/dokum/ornek-kisa-vize.json",sourcePath=join(prod,src);
  const receipt="data/auzef/yayin/youtube/durum/ornek.json",receiptPath=join(prod,receipt);
  const sidecar=join(root,"data/calisma-odasi-medya/ornek/youtube-"+ID+".json"),contract=join(root,"data/calisma-odasi-medya/auzef--ornek.json");
  write(catalog,{kanal:"https://www.youtube.com/channel/"+chan+"?sub_confirmation=1",dersler:{[scope]:[{baslik:"Örnek Vize",url:"https://youtu.be/"+ID}]}});
  write(cache,{kanal:chan,videolar:[{id:ID,gizlilik:"public",isleme:"succeeded",sure:"PT10S"}]});
  const source={ders:scope,video:"https://youtu.be/"+ID,sure:10,privateNote:"asla-aktarilmaz",bolumler:[{bas:0,bit:5,metin:"Bir",konusmaci:"Can",unite:100},{bas:5,bit:10,metin:"İki",guven:1}]};
  write(sourcePath,source);
  const entry={video_id:ID,ders:scope,kaynak_dokum:src,sha256:createHash("sha256").update(readFileSync(sourcePath)).digest("hex"),sure:10,satir:2,durum:"hazir-id-ders-sure"};
  const inventory={adaylar:[entry]};
  const plan=()=>planTranscriptImports(root,prod,inventory,mergeVideo);
  return {root,prod,catalog,cache,sourcePath,source,sidecar,contract,receipt,receiptPath,entry,inventory,plan};
}
const rehash=f=>{f.entry.sha256=createHash("sha256").update(readFileSync(f.sourcePath)).digest("hex")};
test("dry-run and idempotent exact public transcript attach; private data/guessed units never exported",t=>{
  const f=fixture(t),p=f.plan();assert.equal(p.report[0].status,"hazir");assert(!existsSync(f.sidecar));assert(!existsSync(f.contract));
  applyTranscriptImports(p);
  const d=read(f.sidecar),c=read(f.contract);
  assert.equal(d.videoId,ID);assert.equal(d.ders,scope);assert(!("privateNote" in d));assert(!("unite" in d.satirlar[0]));assert.equal(c.medyalar[0].dokum,"medya/youtube-"+ID+".json");
  const again=f.plan();assert.equal(again.report[0].status,"mevcut-pointer-korundu");assert.equal(again.files.size,0);
});
test("altered source bytes are rejected; mismatched exact source video or scope fail closed",t=>{
 const f=fixture(t);write(f.sourcePath,{...f.source,video:"https://youtu.be/xxxDEF01234"});
 assert.equal(f.plan().report[0].reason,"kaynak-hash");rehash(f);assert.equal(f.plan().report[0].reason,"kaynak-eslesmesi");
});
test("private or duration-mismatched cache cannot be overridden by receipt",t=>{
 const f=fixture(t);write(f.cache,{kanal:chan,videolar:[{id:ID,gizlilik:"private",isleme:"succeeded",sure:"PT10S"}]});
 assert.equal(f.plan().report[0].reason,"katalog-yayin-sure");
 write(f.cache,{kanal:chan,videolar:[{id:ID,gizlilik:"public",isleme:"succeeded",sure:"PT20S"}]});
 assert.equal(f.plan().report[0].reason,"katalog-yayin-sure");
});
test("cache missing can use exact successful public receipt duration",t=>{
 const f=fixture(t);write(f.cache,{kanal:chan,videolar:[]});assert.equal(f.plan().report[0].reason,"yayin-kaniti");
 f.entry.yayin_makbuzu=f.receipt;write(f.receiptPath,{video_id:ID,ders_id:"ornek",sure:10,gizlilik:"public",tamam:"2026-12-21T12:00:00Z",acik:"2026-12-21T12:00:00Z"});
 assert.equal(f.plan().report[0].status,"hazir");
});
test("legacy orphan sidecar conflict and policy exclusion preserve data",t=>{
 const f=fixture(t);write(f.sidecar,{medya:"youtube-"+ID,satirlar:[{bas:0,bit:1,metin:"eski"}]});
 const old=readFileSync(f.sidecar,"utf8"),p=f.plan();assert.equal(p.report[0].reason,"mevcut-dokum-farkli");
 assert.throws(()=>applyTranscriptImports(p));assert.equal(readFileSync(f.sidecar,"utf8"),old);
 write(join(f.root,"src/data/youtube-yayin-disi.json"),{[scope]:[ID]});assert.equal(f.plan().report[0].reason,"yayin-disi");
});
test("invalid timing and stale destination abort before write",t=>{
 const f=fixture(t);write(f.sourcePath,{...f.source,bolumler:[{bas:0,bit:5,metin:"Bir"},{bas:5,bit:4,metin:"İki"}]});rehash(f);
 assert.equal(f.plan().report[0].reason,"zamanlama-kapisi");write(f.sourcePath,f.source);rehash(f);
 const p=f.plan();write(f.contract,{v:1,uni:"auzef",ders:"ornek",medyalar:[]});
 assert.throws(()=>applyTranscriptImports(p),/plan sonrası/);assert(!existsSync(f.sidecar));
});
test("identical cached duplicates do not block; conflicting evidence does",t=>{
 const f=fixture(t),c=read(f.cache);c.videolar.push({...c.videolar[0]});write(f.cache,c);assert.equal(f.plan().report[0].status,"hazir");
 c.videolar[1].sure="PT11S";write(f.cache,c);assert.equal(f.plan().report[0].reason,"katalog-video-celiskisi");
});
