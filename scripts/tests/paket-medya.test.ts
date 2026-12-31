import { describe, expect, it } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { adayKonular, roomLosses } from "../calisma-odasi-paketle.mjs";

it("preserves short transcripts and keeps similarly named courses apart", () => {
  const tmp = mkdtempSync(join(tmpdir(), "paket-medya-"));
  try {
    for (const course of ["hukukun-temel-kavramlari", "temel-tasarim"]) {
      const dir = join(tmp, "books", "ataturk-aof", course, "kitap");
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, "unite-01.mdx"),
        '---\nunite: 1\nbaslik: "Temel"\n---\n<Konu id="k-1.1" no="1.1" baslik={"Temel"} sayfa={1}>\n' +
          "Hukuk kuralları ve temel tasarım kavramları ders kapsamında açıklanır. ".repeat(
            20,
          ) +
          "\n</Konu>",
      );
    }
    // Units after the vize range are packed for ATA courses too.
    writeFileSync(
      join(tmp, "books", "ataturk-aof", "hukukun-temel-kavramlari", "kitap", "unite-08.mdx"),
      '---\nunite: 8\nbaslik: "Final"\n---\n<Konu id="k-8.1" no="8.1" baslik={"Final"} sayfa={1}>\n' +
        "Borçlar hukuku final ünitesinde açıklanır. ".repeat(20) +
        "\n</Konu>",
    );
    const transcripts = join(tmp, "transcripts");
    mkdirSync(transcripts);
    const lines = [
      { bas: 0, bit: 1, konusmaci: "Can", metin: "Bu bir test konusudur." },
    ];
    writeFileSync(
      join(transcripts, "hukukun-temel-kavramlari-kisa-vize.json"),
      JSON.stringify({
        ders: "ataturk-aof/hukukun-temel-kavramlari",
        video: "https://youtu.be/EmxtszdvBbU",
        sure: 1,
        bolumler: lines,
      }),
    );
    // A distinct test-only ID has no public sidecar, so the one-line legacy
    // transcript must survive independently of the real first-party video.
    const shortId = "aBcDeFgHiJ0";
    writeFileSync(
      join(transcripts, "hukukun-temel-kavramlari-kisa-final-fixture.json"),
      JSON.stringify({
        ders: "ataturk-aof/hukukun-temel-kavramlari",
        video: `https://youtu.be/${shortId}`,
        sure: 1,
        bolumler: lines,
      }),
    );
    writeFileSync(
      join(transcripts, "temel-tasarim-i-kisa-vize.json"),
      JSON.stringify({
        ders: "ataturk-aof/temel-tasarim-i",
        video: "https://youtu.be/L4dXF_mRzcA",
        sure: 1,
        bolumler: lines,
      }),
    );
    execFileSync(
      process.execPath,
      [
        "scripts/calisma-odasi-paketle.mjs",
        "hukukun-temel-kavramlari",
        "temel-tasarim",
      ],
      {
        env: {
          ...process.env,
          KITAP_DIZINI: join(tmp, "books"),
          DOKUM_DIZINI: transcripts,
          CALISMA_CIKTI: join(tmp, "output"),
          CALISMA_EK_DIZINI: join(tmp, "ek"),
          CALISMA_GEMINI: "0",
        },
        stdio: "pipe",
        timeout: 30000,
      },
    );
    const law = JSON.parse(
      readFileSync(join(tmp, "output/hukukun-temel-kavramlari.json"), "utf8"),
    );
    const published = JSON.parse(readFileSync(
      "data/calisma-odasi-medya/hukukun-temel-kavramlari/youtube-EmxtszdvBbU.json", "utf8",
    ));
    expect(published.ders).toBe("ataturk-aof/hukukun-temel-kavramlari");
    expect(published.videoId).toBe("EmxtszdvBbU");
    expect(published.sahiplik).toBe("birinci-taraf");
    const current = law.medyalar.filter((m: { kaynak: string }) => m.kaynak === published.videoId);
    expect(current).toHaveLength(1);
    expect(current[0].satirlar.map((r: { bas: number; bit: number; m: string }) => [r.bas, r.bit, r.m]))
      .toEqual(published.satirlar.map((r: { bas: number; bit: number; metin: string }) => [r.bas, r.bit, r.metin]));
    const short = law.medyalar.find((m: { kaynak: string }) => m.kaynak === shortId);
    expect(short.satirlar).toHaveLength(1);
    expect(short.satirlar[0].m).toBe(lines[0].metin);
    expect(law.uniteler.map((u: { no: number }) => u.no)).toEqual([1, 8]);
    expect(law.kitapOzeti).toMatch(/^[0-9a-f]{40}$/);
    const design = JSON.parse(
      readFileSync(join(tmp, "output/temel-tasarim.json"), "utf8"),
    );
    expect(
      design.medyalar.some(
        (m: { kaynak: string }) => m.kaynak === "L4dXF_mRzcA",
      ),
    ).toBe(false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

it("matches a final's lines only with the units its title names", () => {
  const topics = [1, 7, 8, 14].map((unite) => ({ no: `${unite}.1`, unite }));
  const units = (baslik: string) => adayKonular({ baslik }, topics).map((k: { unite: number }) => k.unite);
  expect(units("Hukuk Final Özeti (8-14. Ünite)")).toEqual([8, 14]);
  expect(units("Hukuk Özeti")).toEqual([1, 7, 8, 14]);
  expect(units("Hukuk Final Özeti (20-24. Ünite)")).toEqual([1, 7, 8, 14]);
});

it("drops empty leaf stubs and merges multi-line headings while keeping parent heading nodes", () => {
  const tmp = mkdtempSync(join(tmpdir(), "paket-yaprak-"));
  try {
    const dir = join(tmp, "books", "ataturk-aof", "yabanci-dil-i", "kitap");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "unite-01.mdx"),
      [
        "---",
        "unite: 1",
        'baslik: "Giriş"',
        "---",
        '<Konu id="k-1.1" no="1.1" baslik={"KONUŞMA"} sayfa={1}>',
        "## 1.1 KONUŞMA",
        "</Konu>",
        '<Konu id="k-1.1.1" no="1.1.1" baslik={"Çeviri (Diyalog)"} sayfa={2}>',
        "### 1.1.1 Çeviri (Diyalog)",
        "<Gorsel sayfa={3} />",
        "</Konu>",
        '<Konu id="k-1.1.2" no="1.1.2" baslik={"İnsanlarla tanışma"} sayfa={2}>',
        "### 1.1.2 İnsanlarla tanışma",
        "Merhaba, tanıştığımıza memnun oldum.",
        "</Konu>",
        '<Konu id="k-1.2" no="1.2" baslik={"GERÇEK KİŞİLER"} sayfa={4}>',
        "## 1.2 GERÇEK KİŞİLER",
        "GERÇEK KİŞİLER DURUMLAR VE YERLEŞİM YERİ",
        "</Konu>",
        '<Konu id="k-1.3" no="1.3" baslik={"DURUMLAR VE YERLEŞİM"} sayfa={4}>',
        "## 1.3 DURUMLAR VE YERLEŞİM",
        "</Konu>",
        '<Konu id="k-1.4" no="1.4" baslik={"YERİ"} sayfa={4}>',
        "## 1.4 YERİ",
        "Yerleşim yeri kişinin sürekli kalma niyetiyle oturduğu yerdir.",
        "</Konu>",
        '<Konu id="k-1.5" no="1.5" baslik={"Özet(devamı)"} sayfa={5}>',
        "## 1.5 Özet(devamı)",
        "</Konu>",
      ].join("\n"),
    );
    const ekAnlatim = join(tmp, "ek", "anlatim");
    mkdirSync(ekAnlatim, { recursive: true });
    writeFileSync(
      join(ekAnlatim, "yabanci-dil-i.json"),
      JSON.stringify({
        "1.2":
          "Sağlanan kaynaklarda sınava hazırlanan bir öğrencinin konuyu eksiksiz öğrenebileceği bir konu anlatımı yazmak için gereken içerik bulunmamaktadır.",
      }),
    );
    execFileSync(process.execPath, ["scripts/calisma-odasi-paketle.mjs", "yabanci-dil-i"], {
      env: {
        ...process.env,
        KITAP_DIZINI: join(tmp, "books"),
        DOKUM_DIZINI: join(tmp, "none"),
        CALISMA_CIKTI: join(tmp, "output"),
        CALISMA_EK_DIZINI: join(tmp, "ek"),
        CALISMA_GEMINI: "0",
      },
      stdio: "pipe",
      timeout: 30000,
    });
    const out = JSON.parse(readFileSync(join(tmp, "output/yabanci-dil-i.json"), "utf8"));
    expect(out.konular.map((k: { no: string }) => k.no)).toEqual(["1.1", "1.1.2", "1.4"]);
    expect(out.konular[1].baslik).toBe("Çeviri (Diyalog): İnsanlarla tanışma");
    expect(out.konular[2].baslik).toBe("Gerçek Kişiler Durumlar ve Yerleşim Yeri");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

it("keeps the Risk final recap and its exact timed lines inside units 7–12", () => {
  const id = "613bd10125e9-final-ozel-ozet-podcast";
  const root = "public/calisma/auzef/risk-altinda-bulunan-cocuklar-ve-egitimleri";
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  const final = manifest.medyalar.find((m: { id: string }) => m.id === id);
  expect(final.baslik).toBe("Final tekrarı (7–12. Ünite)");
  const starts: number[] = [];
  let lines = 0;
  for (let unit = 1; unit <= 12; unit++) {
    const pkg = JSON.parse(readFileSync(join(root, `unite-${String(unit).padStart(2, "0")}.json`), "utf8"));
    const m = pkg.medyalar.find((x: { id: string }) => x.id === id);
    if (unit < 7) {
      expect(m).toBeUndefined();
      continue;
    }
    expect(m.satirlar.length).toBeGreaterThan(0);
    expect(m.satirlar.every((s: { u?: number; bit: number }) => s.u === unit && s.bit <= final.sure)).toBe(true);
    starts.push(m.satirlar[0].bas);
    lines += m.satirlar.length;
  }
  expect(starts).toEqual([0.3, 178.2, 296.9, 374.5, 433.7, 496.3]);
  expect(lines).toBe(115);
});

describe("roomLosses", () => {
  const video = (kaynak: string, lines: number) => ({ kaynak, satirlar: Array.from({ length: lines }, (_, i) => ({ i })) });
  const room = (units: number[], medyalar: ReturnType<typeof video>[]) => ({ uniteler: units.map((no) => ({ no })), medyalar });

  it("names a unit and a transcript the new package drops", () => {
    expect(roomLosses(room([1, 2], [video("A", 5)]), room([1], [video("A", 0)]))).toEqual(["ünite 2", "döküm A"]);
  });

  it("accepts growth, a removed video and a shorter new transcript", () => {
    expect(roomLosses(room([1], [video("A", 5), video("B", 3)]), room([1, 2], [video("A", 4), video("C", 9)]))).toEqual([]);
  });
});
