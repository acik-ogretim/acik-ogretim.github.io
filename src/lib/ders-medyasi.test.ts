import { describe, expect, it } from "vitest";
import { mergeMedia, youtubeId } from "./ders-medyasi";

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
