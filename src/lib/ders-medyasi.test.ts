import { describe, expect, it } from "vitest";
import { courseMedia, courseMediaWithTranscripts, transcriptFiles, mergeMedia, ownedTranscript, youtubeId } from "./ders-medyasi";

const summaries = [
  {
    "baslik": "Vize Özeti",
    url: "https://youtu.be/vPk6-7HQDkY",
    liste: "https://www.youtube.com/playlist?list=X",
    bolumler: [
      { sn: 0, "baslik": "Giriş" },
      { sn: 60, "baslik": "Konu" },
    ],
  },
];

describe("mergeMedia", () => {
  it("shows a video that is in both sources once and keeps its chapters", () => {
    const m = mergeMedia(summaries, { medyalar: [{ tur: "youtube", "baslik": "Vize Özeti", kaynak: "vPk6-7HQDkY" }] });
    expect(m.videos).toHaveLength(1);
    expect(m.videos[0]?.chapters).toHaveLength(2);
    expect(m.videos[0]?.playlist).toContain("playlist");
  });
  it("adds extra videos, files and audio from the contract", () => {
    const m = mergeMedia(summaries, {
      medyalar: [
        { tur: "youtube", "baslik": "Final Özeti", kaynak: "AAAAAAAAAAA" },
        { tur: "ses", "baslik": "Ünite 1 özeti", kaynak: "https://medya.zeki.website/u1.mp3" },
      ],
      dosyalar: [
        { tur: "ses", "baslik": "1. Ünite", kaynak: "https://medya.zeki.website/a.mp3" },
        { tur: "video", "baslik": "Anlatım", kaynak: "https://medya.zeki.website/b.mp4" },
      ],
    });
    expect(m.videos.map((v) => v.title)).toEqual(["Vize Özeti", "Final Özeti", "Anlatım"]);
    expect(m.audios).toEqual([
      { title: "Ünite 1 özeti", src: "https://medya.zeki.website/u1.mp3" },
      { title: "1. Ünite", src: "https://medya.zeki.website/a.mp3" },
    ]);
    expect(m.empty).toBe(false);
  });
  it("rejects a contract with foreign hosts and reports empty when nothing is left", () => {
    const m = mergeMedia([], { dosyalar: [{ tur: "ses", "baslik": "x", kaynak: "https://baska.example/a.mp3" }] });
    expect(m.empty).toBe(true);
  });
  it("reads the id from a timestamped YouTube link", () => {
    expect(youtubeId("https://youtu.be/vPk6-7HQDkY?t=30")).toBe("vPk6-7HQDkY");
  });
});


describe("ATA first-party final captions", () => {
  it.each([
    ["sosyal-hizmet-bilimine-giris", "JTEzQ7ke1cI", "cfO0B0mXRno", 168, 258],
    ["kamu-yonetimi", "sTfYZ1QXpbg", "RgDXGzN5VMM", 172, 300],
  ] as const)("shows only owned captions and keeps both exam videos for %s", async (slug, finalId, vizeId, count, vizeCount) => {
    const { videos } = await courseMediaWithTranscripts("ataturk-aof", slug);
    const final = videos.find((v) => v.id === finalId);
    const vize = videos.find((v) => v.id === vizeId);
    expect(videos.filter((v) => v.id === finalId)).toHaveLength(1);
    expect(final?.chapters).toHaveLength(29);
    expect(final?.transcript).toHaveLength(count);
    expect(videos.filter((v) => v.id === vizeId)).toHaveLength(1);
    expect(vize?.chapters).toHaveLength(17);
    expect(vize?.transcript).toHaveLength(vizeCount);
    expect(vize?.transcript?.[0]).toMatchObject({sec:0, title:expect.stringContaining("vize kısa tekrar")});
  });
  it("rejects mismatched or clipped captions", () => {
    const valid = {ders: "ataturk-aof/test", videoId: "JTEzQ7ke1cI", medya:"youtube-JTEzQ7ke1cI", sure:100, sahiplik:"birinci-taraf", yayinaUygun:true, konuEslemesi:"acik", satirlar:[{bas:0,bit:100,metin:"Tam kayıt"}]};
    expect(ownedTranscript(valid, valid.ders, valid.videoId)).toEqual([{sec:0,title:"Tam kayıt"}]);
    expect(ownedTranscript(valid, valid.ders, "sTfYZ1QXpbg")).toBeUndefined();
    expect(ownedTranscript({...valid,satirlar:[{bas:0,bit:5,metin:"Eksik kayıt"}]}, valid.ders, valid.videoId)).toBeUndefined();
  });
});


describe("ATA SOH1009 exact video crosswalk", () => {
  it.each(["sosyal-hizmet", "sosyal-hizmetler"])("reuses verified chapters without transcript tags for %s", async (department) => {
    const videos = (await courseMediaWithTranscripts("ataturk-aof", "sosyoloji", { department, code: "SOH1009" })).videos;
    expect(videos.filter((v) => v.id === "1CsJ2AeNWws")).toHaveLength(1);
    const finals = videos.filter((v) => v.id === "WEfBq0Yt734");
    expect(finals).toHaveLength(1);
    expect(finals[0]?.chapters).toHaveLength(37);
    expect(finals[0]?.transcript).toBeUndefined();
  });
  it("does not alias an unverified program, course code, or unknown route", () => {
    const ids = ["1CsJ2AeNWws", "WEfBq0Yt734"];
    for (const route of [undefined, {department:"halkla-iliskiler-ve-tanitim",code:"SOH1009"}, {department:"sosyal-hizmet",code:"SOH1007"}]) {
      expect(courseMedia("ataturk-aof", "sosyoloji", route).videos.some(v => ids.includes(v.id ?? ""))).toBe(false);
    }
  });
});

describe("ATA İletişime Giriş exact Final", () => {
  it("keeps one final and one vize with their own verified captions", async () => {
    const videos = (await courseMediaWithTranscripts("ataturk-aof", "iletisime-giris")).videos;
    const finals = videos.filter((v) => v.id === "tSGjfpnvTTk");
    expect(finals).toHaveLength(1);
    expect(finals[0]?.chapters).toHaveLength(40);
    expect(finals[0]?.transcript).toHaveLength(726);
    expect(videos.filter((v) => v.id === "-3GmS9PO9y4")).toHaveLength(1);
    const vize = videos.find((v) => v.id === "-3GmS9PO9y4");
    expect(vize?.chapters).toHaveLength(12);
    expect(vize?.transcript).toHaveLength(150);
    expect(vize?.transcript?.[0]).toMatchObject({sec:0,title:expect.stringContaining("İletişime Giriş dersinin vize")});
    expect(vize?.transcript?.at(-1)?.sec).toBe(1874.95);
    expect(courseMedia("anadolu-aof", "iletisime-giris").videos.some((v) => v.id === "tSGjfpnvTTk")).toBe(false);
  });
});


describe("AUZEF Oyun ve Oyun Terapisi verified final delivery", () => {
  it("keeps the vize, serves the exact first-party final transcript and excludes the retired video", async () => {
    const videos = (await courseMediaWithTranscripts("auzef", "oyun-ve-oyun-terapisi")).videos;
    expect(videos.map(v => v.id)).toEqual(["QVJ8xLTjJ88", "eqnURHyGRWo"]);
    const final = videos.find(v => v.id === "eqnURHyGRWo");
    expect(final?.chapters).toHaveLength(36);
    expect(final?.chapters).toContainEqual({sec:1115, title:"Altıncı Ünite: Filial Terapinin Temelleri"});
    expect(final?.transcript).toHaveLength(297);
    expect(final?.transcript?.[0]).toMatchObject({sec:0.05, title:expect.stringContaining("final özetine hoş geldiniz")});
    expect(final?.transcript?.at(-1)?.sec).toBe(5326.05);
  });
});

describe("AUZEF Türk Dili I video versions", () => {
  it("lists only the playable exam summaries with their own chapter lists", async () => {
    const { videos } = await courseMediaWithTranscripts("auzef", "turk-dili-i");
    expect(videos.map((v) => v.id)).toEqual(["TFtskl5QzXI", "B8aLT7OHYyg"]);
    expect(videos.map((v) => v.chapters?.length)).toEqual([23, 23]);
    expect(videos[0]?.transcript).toHaveLength(634);
  });
});

it("excludes the withdrawn Anne Baba Eğitimi video without losing the current summaries", () => {
  const ids = courseMedia("auzef", "anne-baba-egitimi").videos.map((v) => v.id);
  expect(ids).not.toContain("dNzbBi79gQg");
  expect(ids).toContain("0xcH9m9GsTY");
  expect(ids).toContain("dbAnXpA7MP0");
});

it("keeps lightweight catalog separate from exact lazy owned transcript file", async () => {
  const basic = courseMedia("ataturk-aof", "sosyal-hizmet-bilimine-giris");
  expect(basic.videos.every(v => !v.transcript)).toBe(true);
  const full = await courseMediaWithTranscripts("ataturk-aof", "sosyal-hizmet-bilimine-giris");
  const file = transcriptFiles(full).find(f => f.mediaId === "youtube-JTEzQ7ke1cI")!;
  expect(file.yol).toBe("medya/youtube-JTEzQ7ke1cI.json");
  expect(JSON.parse(file.metin)).toHaveLength(168);
  expect(Object.keys(JSON.parse(file.metin)[0])).toEqual(["sec","title"]);
  expect(transcriptFiles(await courseMediaWithTranscripts("anadolu-aof", "iletisime-giris")).some(f => f.mediaId === "youtube-tSGjfpnvTTk")).toBe(false);
});
