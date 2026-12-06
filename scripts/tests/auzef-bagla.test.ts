import { expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  audioUnit,
  assetTitle,
  normalizeQuestionText,
  isRichExplanation,
  mergeAuzefExplanations,
} from "../auzef-bagla.mjs";
it("distinguishes a unit recording from a combined summary", () => {
  expect(audioUnit("Unite_07_Podcast_Gemini_Audio.mp3")).toBe(7);
  expect(audioUnit("Unite_01_Ozet_Podcast.mp3")).toBe(1);
  expect(audioUnit("Unite_01_05_Ozel_Ozet_Podcast.mp3")).toBeNull();
  expect(audioUnit("Vize_Ozel_Ozet_Podcast.mp3")).toBeNull();
  expect(assetTitle("Soru_Cozumu_Final_Unite_06_10.mp4")).toBe(
    "Final soru çözümü",
  );
  expect(assetTitle("Unite_07_Podcast_Gemini_Audio.mp3")).toBe(
    "Uzun anlatım · Ünite 7",
  );
});
it("merges only rich non-template explanations into empty questions after stripping HTML", () => {
  expect(
    normalizeQuestionText(
      "<strong>…….. yaklaşımı</strong>,<br/>uygun ifade&nbsp;hangisidir?",
    ),
  ).toBe("... yaklaşımı , uygun ifade hangisidir?");
  expect(
    isRichExplanation(
      "1. Ünite kapsamında doğru cevap: Okul öncesi eğitimle bütünleştirilmiş aile eğitimi yaklaşımı.",
    ),
  ).toBe(false);
  expect(isRichExplanation("None")).toBe(false);
  expect(isRichExplanation("Kısa açıklama.")).toBe(false);

  const dir = mkdtempSync(join(tmpdir(), "auzef-soru-"));
  try {
    mkdirSync(join(dir, "root/data/questions/auzef"), { recursive: true });
    mkdirSync(join(dir, "source/data/auzef-paket/ornek-ders"), {
      recursive: true,
    });
    writeFileSync(
      join(dir, "root/data/questions/auzef/ornek-ders.json"),
      JSON.stringify([
        {
          id: "q1",
          unitNumber: 1,
          text: "<strong>…….. yaklaşımı</strong><br/>hangisidir?",
          correctAnswer: "A",
          options: { A: "Bir", B: "İki" },
        },
        {
          id: "q2",
          unitNumber: 1,
          text: "Var olan açıklama korunmalı mı?",
          correctAnswer: "B",
          options: { A: "Bir", B: "İki" },
          explanation:
            "Mevcut zengin açıklama kesinlikle ezilmemeli ve olduğu gibi korunmalıdır.",
        },
        {
          id: "q3",
          unitNumber: 2,
          text: "Şablon açıklama elenmeli mi?",
          correctAnswer: "C",
          options: { A: "Bir", B: "İki", C: "Üç" },
        },
      ]),
    );
    const rich =
      "Metinde okul öncesi eğitim kurumuna devam eden çocukların anne-babalarına hem kurumda hem evde eğitim verilmesi açıklanmaktadır.";
    writeFileSync(
      join(
        dir,
        "source/data/auzef-paket/ornek-ders/resmi-cikmis-sorular.json",
      ),
      JSON.stringify([
        {
          text: ".... yaklaşımı hangisidir?",
          explanation: rich,
        },
        {
          text: "Var olan açıklama korunmalı mı?",
          explanation:
            "Bu yeni açıklama var olan açıklamayı kesinlikle ezmemelidir çünkü soru zaten açıklamalıdır.",
        },
        {
          text: "Şablon açıklama elenmeli mi?",
          explanation:
            "2. Ünite kapsamında doğru cevap: Üç seçeneği olarak belirtilmiştir ve şablondur.",
        },
      ]),
    );
    const result = mergeAuzefExplanations(
      join(dir, "root"),
      join(dir, "source"),
    );
    expect(result).toEqual([
      { slug: "ornek-ders", added: 1, explained: 2, total: 3 },
    ]);
    const saved = JSON.parse(
      readFileSync(
        join(dir, "root/data/questions/auzef/ornek-ders.json"),
        "utf8",
      ),
    );
    expect(saved[0].explanation).toBe(rich);
    expect(saved[1].explanation).toBe(
      "Mevcut zengin açıklama kesinlikle ezilmemeli ve olduğu gibi korunmalıdır.",
    );
    expect(saved[2].explanation).toBeUndefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
