// Package a bounded, local Capacitor webDir from the exact existing Pages build.
// Never bundle all lesson data or silently substitute another source/UI.
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile, open } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const PORTAL_ORIGIN = "https://acik-ogretim.github.io";
export const SHELL_LIMIT = 80 * 1024 * 1024;
export const ROUTE_PACK_LIMIT = 256 * 1024 * 1024;
// The native origin must never execute remotely loaded script. Only pinned release code is active.
export const NATIVE_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; media-src 'self' https:; connect-src 'self' https://acik-ogretim.github.io; frame-src https://www.youtube.com https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'">`;
export function servedHtml(bytes) {
  const text = bytes.toString("utf8");
  const head = /<head(?:\s[^>]*)?>/i;
  if (head.test(text)) return Buffer.from(text.replace(head, m => m + NATIVE_CSP));
  const doc = /^<!doctype[^>]*>/i;
  return Buffer.from(doc.test(text) ? text.replace(doc, m => m + NATIVE_CSP) : NATIVE_CSP + text);
}

const EXT = /\.(?:html|json|js|mjs|css|svg|png|webp|jpe?g|gif|ico|woff2?|ttf|otf|avif|wasm)$/i;
const CORE = new Set(["manifest.json","favicon.svg","favicon-32.png","apple-touch-icon.png","android-chrome-192x192.png","logo.svg","simge.svg","veri/dersler.json","cevrimdisi-surum.json"]);
export function assetPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || /[\\%?#\x00-\x1f]/u.test(value)) throw new Error("Invalid portal asset path");
  const parts = value.split("/").filter(Boolean);
  if (parts.some(p => p === "." || p === ".." || p.startsWith("."))) throw new Error("Invalid portal asset path");
  if (parts.join("/") !== value.slice(1).replace(/\/$/, "")) throw new Error("Invalid portal asset path");
  const rel = parts.join("/");
  return !rel || value.endsWith("/") || !path.posix.extname(rel) ? (rel ? rel + "/index.html" : "index.html") : rel;
}
function eligible(rel) {
  return EXT.test(rel) && rel.split("/").every(x => !x.startsWith(".") && !/[\\%?#\x00-\x1f]/u.test(x)) &&
    !rel.startsWith("llms") && !rel.startsWith("native-pages/") && rel !== "portal-assets.json" && !rel.endsWith(".map") && rel !== "sw.js";
}
function shell(rel, universities) {
  const parts = rel.split("/");
  return CORE.has(rel) || /\.(?:m?js|css|wasm)$/i.test(rel) || rel.startsWith("_astro/") || rel.startsWith("cevrimdisi-surum/") ||
    (parts.length === 1 && !rel.endsWith(".json") && !rel.endsWith(".js") && !rel.endsWith(".mjs") && !rel.endsWith(".html")) ||
    (parts.at(-1) === "index.html" && (parts.length <= 2 || (parts.length === 3 && (universities.has(parts[0]) || parts[0] === "takvim"))));
}
async function digest(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
async function walk(root, relative = "") {
  const found = [];
  for (const item of (await readdir(path.join(root,relative), {withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,"en"))) {
    const rel = path.posix.join(relative,item.name);
    if (item.isSymbolicLink()) throw new Error("Symlink in build: " + rel);
    if (item.isDirectory()) found.push(...await walk(root,rel));
    else if (item.isFile() && eligible(rel)) found.push(rel);
  }
  return found;
}
export async function prepareShell({dist, out, commit, limit = SHELL_LIMIT, routeLimit = ROUTE_PACK_LIMIT}) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("Exact Pages commit required");
  dist=path.resolve(dist); out=path.resolve(out);
  if (out===dist || out.startsWith(dist+path.sep)) throw new Error("Output must be outside input");
  const version=JSON.parse(await readFile(path.join(dist,"cevrimdisi-surum.json"),"utf8"));
  const universities=new Set(Object.keys(version.uniler??{}));
  if (!universities.size) throw new Error("Real portal university manifest required");
  const paths=await walk(dist), assets={};
  let shellBytes=0, totalBytes=0, count=0, routeBytes=0, routeCount=0;
  await mkdir(path.dirname(out),{recursive:true});
  try { await lstat(out); throw new Error("Output already exists"); } catch(e) { if(e.code!=="ENOENT") throw e; }
  const temporary=await mkdtemp(path.join(path.dirname(out),".hybrid-shell-"));
  const packedHashes=new Map();
  let archive;
  try {
    archive=await open(path.join(temporary,"native-pages.bin"),"wx");
    for (const rel of paths) {
      const file=path.join(dist,rel), size=(await lstat(file)).size, bundled=shell(rel,universities);
      const transformed=rel.endsWith(".html") ? servedHtml(await readFile(file)) : undefined;
      const entry={sha256:await digest(file),bytes:size,bundled,...(transformed ? {servedSha256:createHash("sha256").update(transformed).digest("hex"),servedBytes:transformed.length} : {})};
      // Executable HTML is immutable local content even when the separately deployed web changes.
      // Keep route bytes compressed and content-addressed; expand only when visited on the device.
      if(transformed && !bundled){
        const packed=deflateRawSync(transformed,{level:6});
        const packedSha256=createHash("sha256").update(packed).digest("hex");
        entry.packed="native-pages.bin";
        entry.packedSha256=packedSha256;entry.packedBytes=packed.length;
        if(!packedHashes.has(packedSha256)){
          const offset=routeBytes;
          routeBytes+=packed.length;
          if(routeBytes>routeLimit) throw new Error("Compressed route pack exceeds byte budget");
          await archive.writeFile(packed);
          packedHashes.set(packedSha256,offset);
        }
        entry.packedOffset=packedHashes.get(packedSha256);
        routeCount++;
      }
      assets[rel]=entry;totalBytes+=size;
      if (bundled) {
        shellBytes+=entry.servedBytes??size; count++;
        if(shellBytes>limit) throw new Error("Local shell exceeds byte budget");
        const target=path.join(temporary,rel);
        await mkdir(path.dirname(target),{recursive:true});
        if(transformed) await writeFile(target,transformed);else await copyFile(file,target);
        if(await digest(target)!==(entry.servedSha256??entry.sha256)) throw new Error("Input changed during copy: "+rel);
      }
    }
    for(const rel of ["index.html","derslerim/index.html","ara/index.html","ayarlar/index.html","offline/index.html","cevrimdisi/index.html","veri/dersler.json",...Array.from(universities,u=>u+"/index.html")]){
      if(!assets[rel]?.bundled) throw new Error("Missing real shell route: "+rel);
    }
    const encoded=JSON.stringify({schema:1,origin:PORTAL_ORIGIN,commit,assets});
    shellBytes+=Buffer.byteLength(encoded);
    if(shellBytes>limit) throw new Error("Local shell + manifest exceeds byte budget");
    await writeFile(path.join(temporary,"portal-assets.json"),encoded);
    await archive.close();archive=undefined;
    await rename(temporary,out);
  }finally{if(archive)await archive.close();await rm(temporary,{recursive:true,force:true});}
  return {commit,origin:PORTAL_ORIGIN,bundledFiles:count,manifestFiles:paths.length,shellBytes,routeCount,routeBytes,totalBytes};
}

if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const [dist,out,commit]=process.argv.slice(2);
  console.log(JSON.stringify(await prepareShell({dist,out,commit})));
}
