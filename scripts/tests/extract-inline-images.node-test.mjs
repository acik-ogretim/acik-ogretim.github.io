import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const run=promisify(execFile);
test('public lesson and AI endpoints share the same hashed image',async()=>{
 const dist=await mkdtemp(join(tmpdir(),'inline-image-test-'));
 try {
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a0QAAAAASUVORK5CYII=';
  const value={text:`<img alt="" src="data:image/png;base64,${png}">`};
  for(const dir of ['ders','calisma','calisma-veri','konu','other']) {await mkdir(join(dist,dir)); await writeFile(join(dist,dir,'test.json'),JSON.stringify(value));}
  await run(process.execPath,[fileURLToPath(new URL('../extract-inline-images.mjs',import.meta.url)),dist]);
  const assets=await readdir(join(dist,'_img'));assert.equal(assets.length,1);
  for(const dir of ['ders','calisma','calisma-veri','konu']) {const j=JSON.parse(await readFile(join(dist,dir,'test.json'),'utf8'));assert.match(j.text,/src="\/_img\/[0-9a-f]{20}\.png"/);assert.ok(!j.text.includes('data:image/'));}
  assert.deepEqual(JSON.parse(await readFile(join(dist,'other/test.json'),'utf8')),value);
 }finally{await rm(dist,{recursive:true,force:true});}
});
