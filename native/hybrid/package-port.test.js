import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { packagePort } from "./package-port.js";
const enc=x=>Buffer.from(x).toString("base64");
const target={uni:"auzef",ders:"real",yol:"/auzef/program/real/",hash:"course-v1",boyut:2000,kabuk:"shell-v1",ad:"Actual fixture"};
function fake(){
  const unit='{"questions":[{"id":"canonical-1"}]}';
  const source=new Map([
    [target.yol,'<html><script src="/_astro/shared.js"></script></html>'],
    [target.yol+"materyaller/","<html>materials</html>"],
    ["/veri/auzef/real.json","{}"],
    ["/ders/auzef/real/index.json",JSON.stringify({dosyalar:[{yol:"unite/1.json",sha256:createHash("sha256").update(unit).digest("hex")}]})],
    ["/ders/auzef/real/unite/1.json",unit],
    ["/_astro/shared.js","export const actual = true;"]
  ]);
  const groups=new Map();
  const group=n=>{if(!groups.has(n))groups.set(n,new Map());return groups.get(n)};
  const reads=[];
  const native={
    read:async({path})=>{reads.push(path);if(!source.has(path))throw Error("not found");return{base64:enc(source.get(path)),mime:path.endsWith(".json")?"application/json":"text/plain",asset:path}},
    cacheGet:async({name,key})=>{const row=group(name).get(key);return row?{found:true,...row}:{found:false}},
    cachePut:async({name,key,asset,metadata})=>{group(name).set(key,metadata!==undefined?{metadata}:{asset,base64:enc(source.get(asset)),mime:"application/json"})},
    cacheKeys:async({name})=>({keys:[...group(name).keys()]}),
    cacheDelete:async({name,key})=>({removed:key?group(name).delete(key):groups.delete(name)}),
    cacheVerify:async({name,keys})=>({ready:keys.every(k=>group(name).has(k))}),
    storage:async()=>({kullanilan:3,kota:1000,kalici:true})
  };
  return {native,source,group,reads};
}
test("same shared course algorithm reaches ready, keeps membership and uses canonical IDs",async()=>{
  const f=fake(),progress=[],port=packagePort(f.native,p=>progress.push(p));
  const result=await port.download(target);
  assert.equal(result.durum,"tamam");
  assert.ok(result.dosyalar.includes("/ders/auzef/real/unite/1.json"));
  assert.ok(result.varliklar.includes("/_astro/shared.js"));
  assert.equal((await packagePort(f.native).list())[0].hash,target.hash);
  assert.equal(progress.at(-1).arkaPlan,false);
  assert.equal((await port.storage()).kalici,true);
  f.group("ao-ders-v1").delete("/ders/auzef/real/unite/1.json");
  assert.equal((await port.list())[0].durum,"yarim","missing native membership is never reported ready");
});
test("bad unit hash never overwrites previous complete download",async()=>{
  const f=fake(),port=packagePort(f.native);
  const old=await port.download(target);
  const wrong='{"questions":[{"id":"wrong"}]}';
  f.source.set("/ders/auzef/real/unite/1.json",wrong);
  f.source.set("/ders/auzef/real/index.json",JSON.stringify({dosyalar:[{yol:"unite/1.json",sha256:"a".repeat(64)}]}));
  await assert.rejects(port.download({...target,hash:"course-v2"}),/güncelleniyor/);
  assert.equal((await port.list())[0].hash,old.hash);
});
