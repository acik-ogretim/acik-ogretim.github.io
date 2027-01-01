import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm, access, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { assetPath, prepareShell } from "./prepare.mjs";
const sha="a".repeat(40);
async function fixture(t) {
  const root=await mkdtemp(path.join(tmpdir(),"ao-hybrid-test-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const dist=path.join(root,"dist"),out=path.join(root,"www");
  async function put(name,content=name){const file=path.join(dist,name);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,content);}
  for(const route of ["","derslerim/","ara/","ayarlar/","offline/","cevrimdisi/","auzef/","auzef/cocuk-gelisimi/","auzef/cocuk-gelisimi/ders/"]) await put(route+"index.html");
  await put("cevrimdisi-surum.json",JSON.stringify({uniler:{auzef:{}}}));
  await put("veri/dersler.json","[]");
  await put("_astro/real.js","// build");
  await put("ders/auzef/ders/unite/1.json",'{"actual":true}');
  await put("sw.js","not for WKWebView");
  await put(".env","not an asset");
  return {dist,out,put};
}
test("canonical local paths and reject traversal/query/encoded aliases",()=>{
  assert.equal(assetPath("/"),"index.html");
  assert.equal(assetPath("/auzef/cocuk-gelisimi"),"auzef/cocuk-gelisimi/index.html");
  assert.equal(assetPath("/ders/a/1.json"),"ders/a/1.json");
  for(const bad of ["../","/../x","/%2e%2e/x","/a//b","/a\\b","/a?x","https://evil.invalid/x","/.env"]) assert.throws(()=>assetPath(bad));
});
test("real routes and data indexed; shell excludes course JSON and SW",async t=>{
  const {dist,out}=await fixture(t);
  const result=await prepareShell({dist,out,commit:sha});
  const m=JSON.parse(await readFile(path.join(out,"portal-assets.json"),"utf8"));
  assert.equal(m.commit,sha);
  assert.match(await readFile(path.join(out,"auzef/cocuk-gelisimi/index.html"),"utf8"),/Content-Security-Policy.*auzef\/cocuk-gelisimi\/index.html/);
  assert.notEqual(m.assets["auzef/cocuk-gelisimi/index.html"].servedSha256,m.assets["auzef/cocuk-gelisimi/index.html"].sha256);
  assert.equal(m.assets["auzef/cocuk-gelisimi/ders/index.html"].bundled,false);
  assert.equal(m.assets["ders/auzef/ders/unite/1.json"].bundled,false);
  assert.match(m.assets["ders/auzef/ders/unite/1.json"].sha256,/^[a-f0-9]{64}$/);
  await assert.rejects(access(path.join(out,"ders/auzef/ders/unite/1.json")));
  assert.equal(m.assets["sw.js"],undefined);assert.equal(m.assets[".env"],undefined);
  assert.ok(result.shellBytes<80*1024*1024);
  await assert.rejects(prepareShell({dist,out,commit:sha}),/already exists/);
});
test("missing route, over-budget, symlink and wrong source fail without output",async t=>{
  const {dist,out,put}=await fixture(t);
  await assert.rejects(prepareShell({dist,out,commit:"main"}),/commit/);
  await assert.rejects(prepareShell({dist,out,commit:sha,limit:1}),/budget/);
  await assert.rejects(access(out));
  await symlink(path.join(dist,"index.html"),path.join(dist,"unsafe.html"));
  await assert.rejects(prepareShell({dist,out,commit:sha}),/Symlink/);
  await rm(path.join(dist,"unsafe.html"));await rm(path.join(dist,"derslerim/index.html"));
  await assert.rejects(prepareShell({dist,out,commit:sha}),/Missing real shell/);
  await assert.rejects(access(out));
});
