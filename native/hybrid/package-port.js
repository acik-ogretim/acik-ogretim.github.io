import { dersIndir, metalariListele } from "../../src/lib/cevrimdisi/paket.ts";
import { ONBELLEK, dersKimligi } from "../../src/lib/cevrimdisi/anahtar.ts";
const origin="https://acik-ogretim.github.io";
const keyOf = value => {
  const url=new URL(typeof value==="string"?value:value.url,origin);
  if(url.origin!==origin || url.search || url.hash)throw new Error("Invalid local package key");
  return url.pathname;
};
function response(row){
  if(row.metadata!==undefined) return new Response(row.metadata,{headers:{"Content-Type":"application/json"}});
  const bytes=Uint8Array.from(atob(row.base64),c=>c.charCodeAt(0));
  return new Response(bytes,{status:200,headers:{"Content-Type":row.mime,"x-ao-native-asset":row.asset}});
}
export function packagePort(native, progress=()=>{}, visible=()=>true){
  const depo={
    async open(name){
      return {
        async match(value){const row=await native.cacheGet({name,key:keyOf(value)});return row.found?response(row):undefined;},
        async put(value,body){
          const key=keyOf(value),asset=body.headers.get("x-ao-native-asset");
          if(key.startsWith("/__cevrimdisi__/"))await native.cachePut({name,key,metadata:await body.text()});
          else if(asset)await native.cachePut({name,key,asset});
          else throw new Error("Package response has no verified native asset");
        },
        async delete(value){return (await native.cacheDelete({name,key:keyOf(value)})).removed;},
        async keys(){return (await native.cacheKeys({name})).keys.map(key=>new Request(origin+key));}
      };
    },
    async delete(name){return (await native.cacheDelete({name})).removed;}
  };
  const ag=async (path,init)=>{
    if(init?.signal?.aborted)throw new DOMException("Aborted","AbortError");
    const row=await native.read({path:keyOf(path)});
    if(init?.signal?.aborted)throw new DOMException("Aborted","AbortError");
    return response(row);
  };
  async function verified(meta){
    if(meta.durum!=="tamam")return meta;
    const [files,assets]=await Promise.all([
      native.cacheVerify({name:ONBELLEK.ders,keys:meta.dosyalar.map(keyOf)}),
      native.cacheVerify({name:ONBELLEK.varlik,keys:meta.varliklar.map(keyOf)})
    ]);
    return files.ready&&assets.ready?meta:{...meta,durum:"yarim"};
  }
  return Object.freeze({
    version:1,
    list:async()=>Promise.all((await metalariListele(depo)).map(verified)),
    async download(target){
      const meta=await dersIndir(target,{depo,ag,oncekiKoru:true,guvenli:async()=>visible(),ilerleme:i=>progress({...i,kimlik:dersKimligi(target.uni,target.ders),arkaPlan:false})});
      const actual=await verified(meta);
      if(actual.durum!=="tamam")throw new Error("Native package is not physically complete");
      return actual;
    },
    storage:()=>native.storage()
  });
}
