// Native publication transcript sidecars, not a second generation pipeline.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { acikSahipliVideoDokumu } from "./acik-video-dokumu.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const encode = (d) => JSON.stringify(d, null, 1) + "\n";
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const ID = /^[\w-]{11}$/;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const scopePattern = /^(ataturk-aof|anadolu-aof|auzef)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const resolveId = (s) => ID.test(s ?? "") ? s : /(?:youtu\.be\/|v=)([\w-]{11})(?:$|[?&#])/.exec(s ?? "")?.[1];
const normalizeScope = (s) => String(s ?? "").replace(/^ata-aof\//,"ataturk-aof/");
const duration = (s) => {
  if (typeof s === "number" && Number.isFinite(s) && s > 0) return s;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(s ?? "");
  return m ? Number(m[1] ?? 0)*3600 + Number(m[2] ?? 0)*60 + Number(m[3] ?? 0) : undefined;
};
const close = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=2;
const ownPath = (root, relative, prefix) => {
  if (typeof relative !== "string" || !relative.startsWith(prefix) || !relative.endsWith(".json")) throw Error("kaynak-dizin");
  const abs = realpathSync(resolve(root,relative));
  const parent = realpathSync(resolve(root,prefix));
  if (!abs.startsWith(parent + sep) || dirname(abs)!==parent) throw Error("kaynak-dizin");
  return abs;
};
// Read only: certificate is a selection, not trusted evidence; re-read source and publication cache.
export function planTranscriptImports(root, production, inventory, mergeVideo) {
  const catalog = json(join(root,"src/data/youtube-videolar.json"));
  const cache = json(join(production,"data/yayin/youtube-katalog.json"));
  const channel = /^UC[\w-]{22}$/.test(catalog.kanal ?? "") ? catalog.kanal : /^https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})(?:$|[?/#])/.exec(catalog.kanal ?? "")?.[1];
  if (!channel || cache.kanal !== channel) throw Error("kanal-eslesmiyor");
  if (!Array.isArray(inventory.adaylar) || !Array.isArray(cache.videolar)) throw Error("envanter-semasi");
  const cacheMap = new Map(), cacheConflicts = new Set();
  for (const v of cache.videolar) {
    const old=cacheMap.get(v.id);
    if(old && (old.gizlilik!==v.gizlilik || old.isleme!==v.isleme || old.sure!==v.sure)) cacheConflicts.add(v.id);
    cacheMap.set(v.id,v);
  }
  const policyPath = join(root,"src/data/youtube-yayin-disi.json");
  const policy = existsSync(policyPath) ? json(policyPath) : {};
  const mediaDir = join(root,"data/calisma-odasi-medya");
  const contracts = new Map(), files = new Map(), report = [], seen = new Set();
  for (const a of inventory.adaylar.filter(x=>x.durum==="hazir-id-ders-sure")) {
    const id=a.video_id, scope=a.ders;
    try {
      const sm=scopePattern.exec(scope ?? "");
      if (!ID.test(id ?? "") || !sm || seen.has(id)) throw Error("kimlik");
      seen.add(id);
      const [,uni,slug]=sm;
      if (!slugPattern.test(slug)) throw Error("ders");
      if ((policy[scope] ?? []).includes(id) || (catalog.calismaDisi?.[scope] ?? []).includes(id)) throw Error("yayin-disi");
      const matches=(catalog.dersler?.[scope] ?? []).filter(v=>resolveId(v.url)===id);
      if(matches.length!==1) throw Error("katalog-eslesmesi");
      const dirs=uni==="ataturk-aof" ? ["ata-aof","ataturk-aof"] : [uni];
      const sourceDir=dirs.find(s=>a.kaynak_dokum?.startsWith("data/"+s+"/yayin/dokum/"));
      if(!sourceDir) throw Error("kaynak-kurum");
      const sourcePath=ownPath(production,a.kaynak_dokum,"data/"+sourceDir+"/yayin/dokum/");
      const raw=readFileSync(sourcePath);
      if(sha(raw)!==a.sha256) throw Error("kaynak-hash");
      const source=JSON.parse(raw);
      if(resolveId(source.video)!==id || normalizeScope(source.ders)!==scope || !close(source.sure,a.sure) ||
        !Array.isArray(source.bolumler) || source.bolumler.length!==a.satir) throw Error("kaynak-eslesmesi");
      if(cacheConflicts.has(id)) throw Error("katalog-video-celiskisi");
      const cached=cacheMap.get(id);
      let proof=false;
      if(cached) {
        if(cached.gizlilik!=="public" || cached.isleme!=="succeeded" || !close(duration(cached.sure),source.sure)) throw Error("katalog-yayin-sure");
        proof=true;
      }
      if(a.yayin_makbuzu) {
        const receiptDir=dirs.find(s=>a.yayin_makbuzu.startsWith("data/"+s+"/yayin/youtube/durum/"));
        if(!receiptDir) throw Error("makbuz-kurum");
        const r=json(ownPath(production,a.yayin_makbuzu,"data/"+receiptDir+"/yayin/youtube/durum/"));
        const rid=resolveId(r.video_id ?? r.video ?? r.url);
        // A legacy receipt without duration doesn't weaken a valid channel-cache proof.
        if(rid!==id || (r.ders_id && r.ders_id!==slug)) throw Error("makbuz-kimlik");
        if(Number.isFinite(r.sure) && !close(r.sure,source.sure)) throw Error("makbuz-sure");
        if(r.gizlilik==="public" && Number.isFinite(Date.parse(r.acik)) && Number.isFinite(Date.parse(r.tamam)) && r.ders_id===slug && close(r.sure,source.sure)) proof=true;
      }
      if(!proof) throw Error("yayin-kaniti");
      const fileKey=uni==="ataturk-aof" ? slug : uni+"--"+slug;
      const contractPath=join(mediaDir,fileKey+".json");
      const prior=contracts.get(contractPath);
      const original=prior ? prior.original : existsSync(contractPath) ? readFileSync(contractPath,"utf8") : null;
      const contract=structuredClone(prior?.doc ?? (original ? JSON.parse(original) : {v:1,uni,ders:slug,medyalar:[]}));
      if(contract.uni!==uni || contract.ders!==slug || !Array.isArray(contract.medyalar)) throw Error("sozlesme-kimlik");
      const med=contract.medyalar.find(m=>m.tur==="youtube" && m.kaynak===id);
      if(med?.dokum) {
        // Never replace an existing pointer (even if it is malformed). Existing archive is reviewed separately.
        report.push({id,scope,status:"mevcut-pointer-korundu"}); continue;
      }
      contract.medyalar=mergeVideo(contract.medyalar,matches[0]);
      const media=contract.medyalar.find(m=>m.tur==="youtube" && m.kaynak===id);
      if(!media || media.id!=="youtube-"+id || (Number.isFinite(media.sure) && !close(media.sure,source.sure))) throw Error("medya-kimlik-sure");
      const sidecarPath=join(mediaDir,slug,"youtube-"+id+".json");
      // Only the published speech and timestamps. No raw generation metadata, hashes, private paths or inferred topic/unit.
      const sidecar={v:1,medya:media.id,videoId:id,ders:scope,sure:source.sure,sahiplik:"birinci-taraf",yayinaUygun:true,konuEslemesi:"acik",
        satirlar:source.bolumler.map(x=>({bas:x.bas,bit:x.bit,metin:x.metin,...(typeof x.konusmaci==="string" ? {konusmaci:x.konusmaci}: {})}))};
      if(!acikSahipliVideoDokumu(sidecar,media,scope,new Map(),()=>false)?.gecerli) throw Error("zamanlama-kapisi");
      const data=JSON.stringify(sidecar)+"\n", prev=existsSync(sidecarPath) ? readFileSync(sidecarPath,"utf8") : null;
      if(prev!==null && !same(JSON.parse(prev),sidecar)) throw Error("mevcut-dokum-farkli");
      media.dokum="medya/"+basename(sidecarPath); media.sure ??= source.sure;
      contracts.set(contractPath,{original,doc:contract});
      files.set(sidecarPath,{original:prev,data});
      report.push({id,scope,status:"hazir",sidecar:sidecarPath.slice(root.length+1),contract:contractPath.slice(root.length+1),bytes:Buffer.byteLength(data),sha256:sha(data)});
    } catch(e) { report.push({id,scope,status:"bekle",reason:e.message}); }
  }
  return {report,files,contracts};
}
// A deliberate second command; re-plan from source before any change and fail closed.
export function applyTranscriptImports(plan) {
  if(plan.report.some(x=>x.status==="bekle")) throw Error("Döküm planında bekleyen kayıt var");
  for(const [p,v] of [...plan.files,...plan.contracts]) {
    const current=existsSync(p)?readFileSync(p,"utf8"):null;
    if(current!==v.original) throw Error("Dosya plan sonrası değişti: "+p);
  }
  // Sidecars first, references last; an interrupted run can recover identical sidecars.
  for(const [p,v] of plan.files) if(v.original===null) { mkdirSync(dirname(p),{recursive:true}); writeFileSync(p,v.data,{flag:"wx"}); }
  for(const [p,v] of plan.contracts) writeFileSync(p,encode(v.doc));
}
