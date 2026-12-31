import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writtenTopic } from '../lib/konu-anlatimi-kaynak.mjs';
const key='anadolu-aof--kurumsal-kimlik-tasarimi.json';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const source=read('data/calisma-odasi/anlatim/'+key);
const room=read('src/data/calisma-odasi/'+key);
const unit=read('public/calisma/anadolu-aof/kurumsal-kimlik-tasarimi/unite-06.json');
test('two corrected topic explanations are bound to exact book title and text, then projected unchanged',()=>{
 for(const id of ['6.2.1','6.3.5']){const t=room.konular.find(x=>x.no===id);const result=writtenTopic(source,t);assert.equal(result.status,'verified');assert.equal(result.text,t.anlatim);assert.equal(unit.konular.find(x=>x.no===id).anlatim,t.anlatim);assert.equal(writtenTopic(source,{...t,baslik:t.baslik+' yanlış'}).status,'stale');assert.equal(writtenTopic(source,{...t,metin:t.metin+' değişti'}).status,'stale');}
});
test('missing or legacy topics do not get classified as verified',()=>{
 assert.equal(writtenTopic({},room.konular[0]).status,'missing');
 const old=room.konular.find(x=>x.no!=='6.2.1'&&x.no!=='6.3.5'&&source[x.no]);assert.ok(old);const result=writtenTopic(source,old);assert.ok(['legacy','legacy-review'].includes(result.status));assert.equal(result.text,source[old.no]);
});

test('Programlama Temelleri teaching stays source-bound and propagates to all five units', async()=>{
 const { topicDisplayTitle }=await import('../calisma-odasi-paketle.mjs');
 assert.equal(topicDisplayTitle('İLİŞKİSEL OPERATÖRLER'),'İlişkisel Operatörler');
 const key='programlama-temelleri.json',data=read('data/calisma-odasi/anlatim/'+key),r=read('src/data/calisma-odasi/'+key);
 const index=new Map(r.konular.map(t=>[t.no,t]));const ids=Object.keys(data._provenance);assert.equal(ids.length,70);
 for(let i=1;i<=5;i++){const u=read('public/calisma/ataturk-aof/programlama-temelleri/unite-'+String(i).padStart(2,'0')+'.json');for(const id of ids.filter(x=>Number(x.split('.')[0])===i)){const t=index.get(id);assert.equal(writtenTopic(data,t).status,'verified');assert.equal(t.anlatim,data[id]);assert.equal(u.konular.find(x=>x.no===id).anlatim,t.anlatim);}}
});
