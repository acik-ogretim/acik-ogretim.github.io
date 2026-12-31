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

test('Programlama Temelleri teaching stays source-bound and propagates to all fourteen units', async()=>{
 const { topicDisplayTitle }=await import('../calisma-odasi-paketle.mjs');
 assert.equal(topicDisplayTitle('İLİŞKİSEL OPERATÖRLER'),'İlişkisel Operatörler');
 const key='programlama-temelleri.json',data=read('data/calisma-odasi/anlatim/'+key),r=read('src/data/calisma-odasi/'+key);
 const index=new Map(r.konular.map(t=>[t.no,t]));const ids=Object.keys(data._provenance);assert.equal(ids.length,200);
 for(let i=1;i<=14;i++){const u=read('public/calisma/ataturk-aof/programlama-temelleri/unite-'+String(i).padStart(2,'0')+'.json');for(const id of ids.filter(x=>Number(x.split('.')[0])===i)){const t=index.get(id);assert.equal(writtenTopic(data,t).status,'verified');assert.equal(t.anlatim,data[id]);assert.equal(u.konular.find(x=>x.no===id).anlatim,t.anlatim);}}
});

test('canonical split headings keep actual source identity after merging',()=>{
 const root='data/calisma-odasi/anlatim/programlama-temelleri.json';const d=read(root);const r=read('src/data/calisma-odasi/programlama-temelleri.json');
 for(const id of ['8.4.4','10.14','11.3','11.4.3']){const t=r.konular.find(x=>x.no===id);assert.equal(writtenTopic(d,t).status,'verified');assert.equal(t.anlatim,d[id]);}
});

import { normalizeRoomTopics, topicDisplayTitle as sharedTopicDisplayTitle } from '../lib/konu-normalize.mjs'
test('split headings, aliases and source content stay consistent without mutating the inputs',()=>{
 const input=[{no:'1.1',unite:1,baslik:'BÖLÜM',metin:'BÖLÜM BAŞLIĞI'},{no:'1.2',unite:1,baslik:'BAŞLIĞI',metin:'Asıl kitap metni'},{no:'1.3',unite:1,baslik:'Boş',metin:''},{no:'1.4',unite:1,baslik:'İKİNCİ KONU',metin:'Başka içerik'}]
 const before=structuredClone(input)
 const r=normalizeRoomTopics(input)
 assert.deepEqual(input,before)
 assert.equal(r.aliases.get('1.1'),'1.2')
 assert.equal(r.aliases.get('1.3'),'1.4')
 assert.equal(r.topics[0].baslik,sharedTopicDisplayTitle('BÖLÜM BAŞLIĞI'))
 assert.equal(r.topics[0].metin,'Asıl kitap metni')
 assert.equal(r.topics[1].metin,'Başka içerik')
})
