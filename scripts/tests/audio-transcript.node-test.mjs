import test from "node:test";
import assert from "node:assert/strict";
import { ownedAudioTranscript, projectionSha, timedTranscriptRows } from "../../src/lib/media-transcript.mjs";
const scope="ataturk-aof/ornek", id="uzun-unite-01";
async function fixture() {
  const raw={v:1,medya:id,satirlar:[{bas:0,bit:5,metin:"Bir"},{bas:5,bit:10,metin:"İki"}]};
  const media={id,tur:"ses",kaynak:"https://medya.zeki.website/ata-aof/ornek/uzun/unite-01.mp3",sure:10,dokum:"medya/"+id+".json"};
  media.dokumKaniti={ders:scope,medya:id,url:media.kaynak,sure:10,yontem:"eslesen-uretim-dokumu",satirSha256:await projectionSha(timedTranscriptRows(raw.satirlar,10,2))};
  return {raw,media};
}
test("exact audio source emits only time and spoken line",async()=>{
  const {raw,media}=await fixture();assert.deepEqual(await ownedAudioTranscript(raw,scope,media),[{sec:0,title:"Bir"},{sec:5,title:"İki"}]);
});
test("wrong scope, external URL, wrong medium and wrong ID fail closed",async()=>{
  const {raw,media}=await fixture();
  for(const [r,s,m] of [[raw,"auzef/ornek",media],[{...raw,medya:"youtube-other"},scope,media],[{...raw,videoId:"abcdefghijk"},scope,media],[raw,scope,{...media,tur:"youtube"}],[raw,scope,{...media,kaynak:"https://evil.example/ata-aof/ornek/uzun/unite-01.mp3"}]]) assert.equal(await ownedAudioTranscript(r,s,m),undefined);
});
test("timeline corruption or changed source text fails projection hash",async()=>{
  const {raw,media}=await fixture();assert.equal(await ownedAudioTranscript({...raw,satirlar:[{bas:0,bit:1,metin:"Bir"}]},scope,media),undefined);
  const changed=structuredClone(raw);changed.satirlar[1].metin="Başka";assert.equal(await ownedAudioTranscript(changed,scope,media),undefined);
  changed.satirlar[1].bit=4;assert.equal(await ownedAudioTranscript(changed,scope,media),undefined);
});
test("no inferred ownership or invented audio SHA",async()=>{
  const {raw,media}=await fixture();assert.equal(await ownedAudioTranscript(raw,scope,{...media,dokumKaniti:undefined}),undefined);
  media.dokumKaniti.yontem="ses-sha256";assert.equal(await ownedAudioTranscript(raw,scope,media),undefined);
  media.dokumKaniti.sesSha256="a".repeat(64);assert.equal((await ownedAudioTranscript(raw,scope,media)).length,2);
  media.dokumKaniti.yontem="eslesen-uretim-dokumu";assert.equal(await ownedAudioTranscript(raw,scope,media),undefined);
});
