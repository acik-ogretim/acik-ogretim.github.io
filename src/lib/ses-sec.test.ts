import { afterEach, describe, expect, it, vi } from "vitest";
import { sesSec } from "./ses-sec";

afterEach(() => vi.unstubAllGlobals());

describe("sesSec", () => {
  const voice = { voiceURI: "tr-test", lang: "tr-TR" } as SpeechSynthesisVoice;

  it.each(["", "bulunamayan"])("%j için cihazın sesini seçmesine izin verir", (uri) => {
    const assignVoice = vi.fn();
    const utter = { lang: "", set voice(value: SpeechSynthesisVoice) { assignVoice(value); } } as SpeechSynthesisUtterance;
    vi.stubGlobal("speechSynthesis", { getVoices: () => [voice] });
    sesSec(utter, uri);
    expect(utter.lang).toBe("tr-TR");
    expect(assignVoice).not.toHaveBeenCalled();
  });

  it("kayıtlı ses bulunduğunda onu kullanır", () => {
    const utter = { lang: "", voice: null } as SpeechSynthesisUtterance;
    vi.stubGlobal("speechSynthesis", { getVoices: () => [voice] });
    sesSec(utter, voice.voiceURI);
    expect(utter.voice).toBe(voice);
    expect(utter.lang).toBe("tr-TR");
  });
});
