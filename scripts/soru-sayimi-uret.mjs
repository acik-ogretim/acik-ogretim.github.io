import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { gzipSync, gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { countQuestionBank, SORU_SAYIM_SURUMU } from "../src/lib/soru-sayimi.ts";

const digest = (x) => createHash("sha256").update(x).digest("hex");
const read=(p)=>JSON.parse(readFileSync(p,"utf8"));
const runGit=(root,...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:32*1024*1024});
export function collectQuestionScope(root) {
  const universities=read(join(root,"data/universities.json"));
  const paths=new Set(["data/universities.json"]);
  const keys=new Set();
  for(const u of universities){
    if(!u.id||u.id.startsWith("test-"))continue;
    const lists=new Map();
    for(const d of u.departments??[]){
      const path=`data/courses/${u.id}/${d.id}.json`;
      paths.add(path);
      if(!existsSync(join(root,path)))continue;
      const rows=read(join(root,path));
      if(!Array.isArray(rows))throw Error("invalid course catalog "+path);
      lists.set(d.id,rows);
    }
    const aliases=new Map();
    for(const c of lists.get("ortak")??[]){
      aliases.set(c.id,c.id);
      for(const a of c.aliases??[]){
        if(aliases.has(a)&&aliases.get(a)!==c.id)throw Error("conflicting common alias "+u.id+"/"+a);
        aliases.set(a,c.id);
      }
    }
    for(const rows of lists.values())for(const c of rows){
      if(!c.id)throw Error("empty course ID");
      keys.add(u.id+"/"+(aliases.get(c.id)??c.id));
    }
  }
  for(const k of keys)paths.add("data/questions/"+k+".json");
  return {keys:[...keys].sort(),paths:[...paths].sort()};
}
export function scopeDigest(root,scope){
 const entries=new Map();
 for(const line of runGit(root,"ls-files","--stage","-z","--","data/universities.json","data/courses","data/questions").split("\0")){
  if(!line)continue;
  const [left,path]=line.split("\t"),[mode,hash,stage]=left.split(" ");
  if(stage!=="0")throw Error("unmerged source "+path);
  if(mode==="100644"||mode==="100755")entries.set(path,hash);
 }
 // Compare against the index whose blob IDs we use, not HEAD. An index edit
 // followed by a worktree revert to HEAD must still hash the actual bytes.
 const dirty=new Set(runGit(root,"diff","--no-ext-diff","--name-only","-z","--","data/universities.json","data/courses","data/questions").split("\0").filter(Boolean));
 // Git intentionally ignores worktree edits under these index flags.
 // Read any existing materialized file rather than trusting its index blob.
 for(const line of runGit(root,"ls-files","-v","-z","--","data/universities.json","data/courses","data/questions").split("\0")){
  if(line&&(line[0]==="S"||line[0]===line[0].toLowerCase()))dirty.add(line.slice(2));
 }
 const algorithm=runGit(root,"rev-parse","--show-object-format").trim();
 const fileDigests=new Map();
 for(const path of scope.paths){
   const file=join(root,path);
   if(!existsSync(file)){fileDigests.set(path,"-");continue}
   const known=entries.get(path);
   if(known&&!dirty.has(path)){fileDigests.set(path,known);continue}
   const bytes=readFileSync(file);
   const hash=createHash(algorithm).update("blob "+bytes.length+"\0").update(bytes).digest("hex");
   fileDigests.set(path,hash);
 }
 const schemaDigest=digest(readFileSync(join(root,"src/lib/schemas.ts")));
 const algorithmDigest=digest(readFileSync(new URL("../src/lib/soru-sayimi.ts",import.meta.url)));
 return {fileDigests,sourceDigest:digest(JSON.stringify({version:SORU_SAYIM_SURUMU,schemaDigest,algorithmDigest,files:[...fileDigests]})),algorithmDigest,schemaDigest};
}
export function generateQuestionSummary(root,{cacheDir,previous}={}){
 const scope=collectQuestionScope(root);
 const source=scopeDigest(root,scope);
 if(previous?.version===SORU_SAYIM_SURUMU&&previous.sourceDigest===source.sourceDigest) return {summary:previous,computation:{reusedSummary:true,readBanks:0,cachedBanks:0,bytes:0}};
 const global=new Set();
 const totals={valid:0,invalid:0,duplicateId:0,duplicateContent:0,conflictingId:0,conflictingAnswer:0,raw:0};
 const universities={};
 let courses=0,nonempty=0,files=0,readBanks=0,cachedBanks=0,bytes=0;
 for(const key of scope.keys){
   const path="data/questions/"+key+".json",hash=source.fileDigests.get(path);
   if(hash==="-")continue;
   files++;
   const file=join(root,path);
   const cacheKey=digest(JSON.stringify([source.schemaDigest,source.algorithmDigest,hash]));
   const cachePath=cacheDir?join(cacheDir,cacheKey+".json.gz"):null;
   let bank;
   if(cachePath&&existsSync(cachePath)){
     bank=JSON.parse(gunzipSync(readFileSync(cachePath)).toString("utf8"));
     cachedBanks++;
   }else{
     const content=readFileSync(file);
     bytes+=content.length;
     const rows=JSON.parse(content.toString("utf8"));
     if(!Array.isArray(rows))throw Error("invalid question bank "+path);
     const fingerprints=[];
     const counts=countQuestionBank(rows,x=>fingerprints.push(x));
     bank={counts,fingerprints};
     if(cachePath){mkdirSync(cacheDir,{recursive:true});writeFileSync(cachePath,gzipSync(JSON.stringify(bank)))}
     readBanks++;
   }
   if(bank.counts.raw>0)nonempty++;
   if(bank.counts.valid>0)courses++;
   const uni=key.split("/")[0];
   const u=universities[uni]??={courses:0,valid:0,raw:0,invalid:0};
   if(bank.counts.valid>0)u.courses++;
   u.valid+=bank.counts.valid;u.raw+=bank.counts.raw;u.invalid+=bank.counts.invalid;
   for(const k of Object.keys(totals)) totals[k]+=bank.counts[k];
   for(const f of bank.fingerprints)global.add(f);
 }
 return {summary:{
  version:SORU_SAYIM_SURUMU,sourceDigest:source.sourceDigest,
  catalogCourses:scope.keys.length,courses,nonempty,files,
  questions:global.size,withinCourseQuestions:totals.valid,crossCourseExactDuplicates:totals.valid-global.size,
  counts:totals,universities,
 },computation:{readBanks,cachedBanks,bytes}};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);
 const option=(name)=>args[args.indexOf(name)+1];
 const root=resolve(args.includes("--root")?option("--root"):fileURLToPath(new URL("..",import.meta.url)));
 const output=resolve(args.includes("--output")?option("--output"):join(root,"data/soru-sayimi.json"));
 const prior=existsSync(output)?read(output):undefined;
 const previous=prior?Object.fromEntries(Object.entries(prior).filter(([key])=>key!=="computation"&&key!=="reusedSummary")):undefined;
 if(args.includes("--check")){
   const scope=collectQuestionScope(root), current=scopeDigest(root,scope);
   if(previous?.version!==SORU_SAYIM_SURUMU||previous.sourceDigest!==current.sourceDigest)throw Error("Question count is stale; regenerate");
   console.log(JSON.stringify(previous));
 }else{
   const result=generateQuestionSummary(root,{cacheDir:args.includes("--cache")?resolve(option("--cache")):join(root,".cache","soru-sayimi"),previous});
   console.log(JSON.stringify({...result.summary,computation:result.computation}));
   if(args.includes("--write")){mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result.summary,null,2)+"\n")}
 }
}
