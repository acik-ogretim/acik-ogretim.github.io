import { describe, expect, it } from "vitest";
import { mediaFailureNotice } from "./media-status";

describe("mediaFailureNotice", () => {
  it("reports an offline connection only when explicitly offline", () => {
    expect(mediaFailureNotice("video", false, "1250L9CD2Fg")).toEqual({ message: "İnternet bağlantısı yok. Döküm, konular, testler ve vurgular çalışır.", youtubeUrl: null });
  });
  it("reports an online video failure without mislabeling it offline", () => {
    const notice = mediaFailureNotice("video", true, "1250L9CD2Fg");
    expect(notice.message).toContain("Video şu anda oynatılamadı");
    expect(notice.message).not.toContain("İnternet bağlantısı yok");
    expect(notice.youtubeUrl).toBe("https://www.youtube.com/watch?v=1250L9CD2Fg");
  });
  it("does not offer a video link for an audio error", () => {
    const notice = mediaFailureNotice("audio", true, "1250L9CD2Fg");
    expect(notice.message).toContain("Ses şu anda oynatılamadı");
    expect(notice.youtubeUrl).toBeNull();
  });
  it("rejects malformed or URL-like video ids", () => {
    for (const malformed of ["", "https://attacker.example", "abc&x=1", "123456789012"]) {
      expect(mediaFailureNotice("video", true, malformed).youtubeUrl).toBeNull();
    }
  });
});
