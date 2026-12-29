import test from "node:test";
import assert from "node:assert/strict";
import { acikSahipliVideoDokumu as parse } from "../lib/acik-video-dokumu.mjs";
const media = { id:"youtube-VlBHV7ZtFfY", kaynak:"VlBHV7ZtFfY", sure:2760.75 };
const topicUnit = new Map([["5.1",5],["7.1",7],["8.2",8]]);
const scope = (_, unit) => unit >= 5 && unit <= 8;
const course = "auzef/okul-oncesi-donemde-duyu-egitimi";
const base = {yayinaUygun:true,konuEslemesi:"acik",sahiplik:"birinci-taraf",medya:media.id,videoId:media.kaynak,ders:course,sure:2760.76,
  satirlar:[
    {bas:0,bit:7,metin:"Giriş",konu:"5.1"},
    {bas:20,bit:25,metin:"Öğrenme",unite:5,konu:"5.1",guven:1},
    {bas:631.2,bit:635,metin:"Altıncı ünite",unite:6,konu:"5.1",guven:1},
    {bas:1367.3,bit:1371.8,metin:"Yedinci ünite",unite:7,konu:"7.99",guven:1},
    {bas:2063.8,bit:2072.8,metin:"Sekizinci ünite",unite:8},
    {bas:2757,bit:2760.76,metin:"Kapanış"},
  ],
};
test("owned matching sidecar keeps exact unit and rejects unproven topics", () => {
  const out=parse(base,media,course,topicUnit,scope);
  assert.ok(out.gecerli);
  assert.deepEqual(out.satirlar.map(x=>[x.u,x.konu]),[[undefined,null],[5,"5.1"],[6,null],[7,null],[8,null],[undefined,null]]);
  assert.equal(out.satirlar.at(-1).bit,2760.76);
});
test("not owned or wrong video, course, duration or time is fail-closed", () => {
  for (const patch of [{yayinaUygun:false},{sahiplik:"harici"},{medya:"youtube-other"},{videoId:"wrong00idXX"},{ders:"ata/test"},{sure:2800},{satirlar:[{bas:5,bit:4,metin:"fault"}]}])
    assert.deepEqual(parse({...base,...patch},media,course,topicUnit,scope),{gecerli:false,satirlar:[]});
});
test("other universities' legacy contracts remain on existing path", () => {
  assert.equal(parse({satirlar:[]},media,"anadolu-aof/course",topicUnit,scope),null);
  assert.deepEqual(parse({...base,satirlar:base.satirlar.slice(0,-1)},media,course,topicUnit,scope),{gecerli:false,satirlar:[]});
  assert.equal(parse(undefined,media,course,topicUnit,scope),null);
});
