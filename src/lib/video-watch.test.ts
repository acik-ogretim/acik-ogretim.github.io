import { describe, expect, it } from "vitest";
import { projectVideoMetadata, supportedVideoKeywords } from "../../scripts/lib/video-seo-projection.mjs";
import { exactVideoMetadata, videoPath, videoSitemapXml, type WatchVideo } from "./video-watch";
import { graf, videoKaynagi, yapisalVeriDenetle } from "./yapisal-veri";
const id = "UNd3pY-DVnE";
const linked = {dersler: {"ataturk-aof/programlama-temelleri": [{url: `https://youtu.be/${id}`}]}};
const row = {id, baslik:"Örnek ders & konu", yayin:"2026-12-30T17:39:28Z", sure:"PT53M58S", kapak:`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, gizlilik:"public", yukleme:"processed", isleme:"succeeded", aciklama:"Örnek açıklama.\n\nBölümler\n00:00 Örnek"};
describe("verified video search source", () => {
  it("keeps only visible, exact existing tags and never copies final topics into the vize page", () => {
    const tags = ["ATA AÖF programlama temelleri", "C++", "STL", "diziler", "dosya işlemleri", "hata ayıklama", "nesne yönelimli programlama", "programlama temelleri", "vize", "vize özeti"];
    const title = "ATA AÖF Programlama Temelleri Vize Özeti (1-7. Ünite)";
    const intro = "Bilgisayar kavramı, donanım ve yazılım temeli, fonksiyon prototipleri ve vize kapanışı.";
    expect(supportedVideoKeywords(tags, title, intro)).toEqual(["ATA AÖF programlama temelleri", "programlama temelleri", "vize", "vize özeti"]);
    expect(supportedVideoKeywords(["C++", "milli gelir", "gelir", "C"], "C++ ve millî gelir", "")).toEqual(["C++", "milli gelir", "gelir"]);
    expect(supportedVideoKeywords(undefined, title, intro)).toEqual([]);
  });
  it("uses only exact published linked metadata and preserves actual date/duration", () => {
    const meta = projectVideoMetadata(linked, {videolar:[row, {...row,id:"AAAAAAAAAAA"}]});
    expect(Object.keys(meta)).toEqual([id]);
    expect(meta[id]?.description).toBe("Örnek açıklama.");
    expect(meta[id]?.uploadDate).toBe(row.yayin);
    expect(meta[id]?.duration).toBe(row.sure);
    expect(projectVideoMetadata(linked,{videolar:[{...row,isleme:"failed"}]})).toEqual({});
    expect(projectVideoMetadata(linked,{videolar:[{...row,gizlilik:"unlisted"}]})).toEqual({});
    expect(projectVideoMetadata(linked,{videolar:[{...row,yayin:""}]})).toEqual({});
    expect(projectVideoMetadata(linked,{videolar:[row]},{"ataturk-aof/programlama-temelleri":[id]})).toEqual({});
    expect(exactVideoMetadata(id, {...meta[id],thumbnailUrl:"https://i.ytimg.com/vi/AAAAAAAAAAA/default.jpg"})).toBeUndefined();
  });
  it("uses one watch URL and actual player in the JSON-LD and escaped sitemap", () => {
    const meta = exactVideoMetadata(id, projectVideoMetadata(linked,{videolar:[row]})[id])!;
    const video: WatchVideo = {...meta,id,path:videoPath(id),coursePath:"/ataturk-aof/bilgi-yonetimi/programlama-temelleri/",courseName:"Programlama Temelleri",universityName:"ATA AÖF"};
    const ld = videoKaynagi("https://acik-ogretim.github.io",video);
    expect(yapisalVeriDenetle(graf(ld))).toEqual([]);
    expect(ld.embedUrl).toBe(`https://www.youtube-nocookie.com/embed/${id}`);
    const xml=videoSitemapXml("https://acik-ogretim.github.io",[video]);
    expect(xml).toContain(`<loc>https://acik-ogretim.github.io/video/${id}/</loc>`);
    expect(xml).toContain("Örnek ders &amp; konu");
    expect(xml).toContain(`<video:player_loc>${ld.embedUrl}</video:player_loc>`);
    expect(xml).not.toContain("content_loc");
  });
});
