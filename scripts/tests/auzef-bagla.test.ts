import { expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  audioUnit,
  assetTitle,
  hasPackagedStudyTopics,
  importAuzef,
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
    const incoming = {
      "ornek-ders": [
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
      ],
    };
    const result = mergeAuzefExplanations(join(dir, "root"), incoming);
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
it("preserves packaged textbook units/topics and prunes excluded YouTube entries during AUZEF import", async () => {
  expect(
    hasPackagedStudyTopics({
      konular: [{ no: "1.1", sayfa: 4, baslik: "Giriş" }],
    }),
  ).toBe(true);
  expect(
    hasPackagedStudyTopics({
      konular: [{ no: "1.1", sayfa: 0, baslik: "Ünite 1" }],
    }),
  ).toBe(false);

  const dir = mkdtempSync(join(tmpdir(), "auzef-guard-"));
  try {
    const root = join(dir, "portal");
    const source = join(dir, "source");
    mkdirSync(join(root, "data/courses/auzef"), { recursive: true });
    mkdirSync(join(root, "data/questions/auzef"), { recursive: true });
    mkdirSync(join(root, "src/data/calisma-odasi"), { recursive: true });
    mkdirSync(join(root, "data/calisma-odasi-medya"), { recursive: true });
    mkdirSync(
      join(
        source,
        "data/projects/auzeff_child_development/oyun_ve_oyun_terapisi/01_raw_textbooks",
      ),
      { recursive: true },
    );

    writeFileSync(
      join(root, "data/courses/auzef/cocuk-gelisimi.json"),
      JSON.stringify([{ id: "oyun-ve-oyun-terapisi", name: "Oyun ve Oyun Terapisi" }]),
    );
    writeFileSync(
      join(root, "data/questions/auzef/oyun-ve-oyun-terapisi.json"),
      JSON.stringify([]),
    );
    writeFileSync(
      join(root, "src/data/youtube-yayin-disi.json"),
      JSON.stringify({ "auzef/oyun-ve-oyun-terapisi": ["xrLFcqNEWsI"] }),
    );
    writeFileSync(
      join(
        source,
        "data/projects/auzeff_child_development/oyun_ve_oyun_terapisi/01_raw_textbooks/Unite_01_Ders_Notu.txt",
      ),
      "Ham ders notu doğrulanmış kitabı ezmemeli.",
    );

    const verifiedUnits = [{ no: 1, baslik: "1. Oyunun Tanımı", konular: ["1.1", "1.2"] }];
    const verifiedTopics = [
      { no: "1.1", unite: 1, sayfa: 12, baslik: "Oyunun Tarihçesi", metin: "Doğrulanmış kitap", html: "<p>Doğrulanmış kitap</p>" },
    ];
    writeFileSync(
      join(root, "src/data/calisma-odasi/auzef--oyun-ve-oyun-terapisi.json"),
      JSON.stringify({
        uni: "auzef",
        ders: "oyun-ve-oyun-terapisi",
        uretim: "2026-12-18",
        uniteler: verifiedUnits,
        konular: verifiedTopics,
        kavramlar: [],
        sorular: {},
        medyalar: [
          { id: "youtube-xrLFcqNEWsI", tur: "youtube", kaynak: "xrLFcqNEWsI", satirlar: [] },
          { id: "youtube-ValidFin001", tur: "youtube", kaynak: "ValidFin001", satirlar: [{ m: "Döküm" }] },
        ],
      }),
    );
    writeFileSync(
      join(root, "data/calisma-odasi-medya/auzef--oyun-ve-oyun-terapisi.json"),
      JSON.stringify({
        v: 1,
        uni: "auzef",
        ders: "oyun-ve-oyun-terapisi",
        medyalar: [
          { id: "youtube-xrLFcqNEWsI", tur: "youtube", kaynak: "xrLFcqNEWsI" },
          { id: "youtube-ValidFin001", tur: "youtube", kaynak: "ValidFin001", dokum: "medya/ValidFin001.json" },
        ],
        dosyalar: [],
      }),
    );

    await importAuzef(root, source, false);

    const savedRoom = JSON.parse(
      readFileSync(
        join(root, "src/data/calisma-odasi/auzef--oyun-ve-oyun-terapisi.json"),
        "utf8",
      ),
    );
    expect(savedRoom.uniteler).toEqual(verifiedUnits);
    expect(savedRoom.konular).toEqual(verifiedTopics);
    expect(savedRoom.medyalar.map((m: { kaynak: string }) => m.kaynak)).toEqual(["ValidFin001"]);

    const savedContract = JSON.parse(
      readFileSync(
        join(root, "data/calisma-odasi-medya/auzef--oyun-ve-oyun-terapisi.json"),
        "utf8",
      ),
    );
    expect(savedContract.medyalar.map((m: { kaynak: string }) => m.kaynak)).toEqual(["ValidFin001"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
