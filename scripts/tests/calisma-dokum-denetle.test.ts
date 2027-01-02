import { expect, it } from "vitest";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

it("packs all three universities in one CALISMA_UNI=all run", () => {
  const tmp = mkdtempSync(join(tmpdir(), "calisma-uc-uni-"));
  try {
    const courses: Array<[string, string]> = [
      ["ataturk-aof", "temel-tasarim"],
      ["anadolu-aof", "hareketli-grafik-tasarimi"],
      ["auzef", "anne-baba-egitimi"],
    ];
    for (const [uni, slug] of courses) {
      const dir = join(tmp, "books", uni, slug, "kitap");
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, "unite-01.mdx"),
        `---\nunite: 1\nbaslik: "Giriş"\n---\n<Konu id="k-1.1" no="1.1" baslik={"Giriş"} sayfa={1}>\n` +
          `${uni} ${slug} dersi birinci ünite temel kavramları ve açıklamaları. `.repeat(12) +
          "\n</Konu>",
      );
    }
    execFileSync(process.execPath, ["scripts/calisma-odasi-paketle.mjs"], {
      env: {
        ...process.env,
        CALISMA_UNI: "all",
        KITAP_DIZINI: join(tmp, "books"),
        DOKUM_DIZINI: join(tmp, "no-transcripts"),
        CALISMA_CIKTI: join(tmp, "rooms"),
        CALISMA_PUBLIC_CIKTI: join(tmp, "public-calisma"),
        CALISMA_EK_DIZINI: join(tmp, "ek"),
        CALISMA_GEMINI: "0",
      },
      stdio: "pipe",
      timeout: 45000,
    });
    expect(existsSync(join(tmp, "rooms", "temel-tasarim.json"))).toBe(true);
    expect(existsSync(join(tmp, "rooms", "anadolu-aof--hareketli-grafik-tasarimi.json"))).toBe(true);
    expect(existsSync(join(tmp, "rooms", "auzef--anne-baba-egitimi.json"))).toBe(true);
    expect(existsSync(join(tmp, "public-calisma", "ataturk-aof", "temel-tasarim", "unite-01.json"))).toBe(true);
    expect(existsSync(join(tmp, "public-calisma", "anadolu-aof", "hareketli-grafik-tasarimi", "unite-01.json"))).toBe(true);
    expect(existsSync(join(tmp, "public-calisma", "auzef", "anne-baba-egitimi", "unite-01.json"))).toBe(true);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

it("filters uncovered units via kapsar and fails red when a covered unit transcript is emptied", () => {
  const tmp = mkdtempSync(join(tmpdir(), "calisma-dokum-kapi-"));
  try {
    const roomDir = join(tmp, "rooms");
    const pubDir = join(tmp, "public", "anadolu-aof", "ornek-ders");
    mkdirSync(roomDir, { recursive: true });
    mkdirSync(pubDir, { recursive: true });

    const lines = [{ i: 0, bas: 0, bit: 5, k: "Can", m: "Birinci ünite girişi.", konu: "1.1", g: 0.9 }];
    writeFileSync(
      join(roomDir, "anadolu-aof--ornek-ders.json"),
      JSON.stringify({
        ders: "ornek-ders",
        uni: "anadolu-aof",
        uretim: "2026-12-08",
        medyalar: [
          {
            id: "kisa-ozet",
            tur: "youtube",
            cesit: "kisa-ozet",
            baslik: "Örnek Ders Vize Özeti (1-4. Ünite)",
            kaynak: "abc123def45",
            sure: 120,
            satirlar: lines,
            konuAraliklari: { "1.1": { ilk: 0, say: 1 } },
          },
        ],
        uniteler: [
          { no: 1, baslik: "Ünite 1", konular: ["1.1"] },
          { no: 5, baslik: "Ünite 5", konular: ["5.1"] },
        ],
        konular: [
          { no: "1.1", baslik: "Giriş", unite: 1, sayfa: 1, html: "<p>Giriş</p>", metin: "Giriş metni." },
          { no: "5.1", baslik: "Final Konusu", unite: 5, sayfa: 50, html: "<p>Final</p>", metin: "Final metni." },
        ],
        kavramlar: [],
        sorular: {},
      }),
    );

    // Unit 1 covered (1-4) and filled; Unit 5 uncovered (outside 1-4) and empty -> gate must pass (exit 0)
    writeFileSync(
      join(pubDir, "unite-01.json"),
      JSON.stringify({
        ders: "ornek-ders",
        uni: "anadolu-aof",
        unite: 1,
        baslik: "Ünite 1",
        medyalar: [{ id: "kisa-ozet", satirlar: lines }],
      }),
    );
    writeFileSync(
      join(pubDir, "unite-05.json"),
      JSON.stringify({
        ders: "ornek-ders",
        uni: "anadolu-aof",
        unite: 5,
        baslik: "Ünite 5",
        medyalar: [],
      }),
    );

    const passRun = spawnSync(
      "python3",
      ["-I", "scripts/calisma-odasi-dokum-denetle.py", "--json", "--room-dir", roomDir, "--public-dir", join(tmp, "public")],
      { encoding: "utf8" },
    );
    expect(passRun.status).toBe(0);
    const passJson = JSON.parse(passRun.stdout);
    expect(passJson.ok).toBe(true);
    expect(passJson.kapsamDisi).toBe(1);
    expect(passJson.paketBosHata).toBe(0);

    // Deliberately empty Unit 1 transcript -> both Python gate and calisma-odasi-denetle.mjs must exit non-zero
    writeFileSync(
      join(pubDir, "unite-01.json"),
      JSON.stringify({
        ders: "ornek-ders",
        uni: "anadolu-aof",
        unite: 1,
        baslik: "Ünite 1",
        medyalar: [{ id: "kisa-ozet", satirlar: [] }],
      }),
    );

    const failPy = spawnSync(
      "python3",
      ["-I", "scripts/calisma-odasi-dokum-denetle.py", "--json", "--room-dir", roomDir, "--public-dir", join(tmp, "public")],
      { encoding: "utf8" },
    );
    expect(failPy.status).toBe(1);
    const failJson = JSON.parse(failPy.stdout);
    expect(failJson.ok).toBe(false);
    expect(failJson.paketBosHata).toBe(1);

    const failNode = spawnSync(process.execPath, ["scripts/calisma-odasi-denetle.mjs"], {
      env: {
        ...process.env,
        CALISMA_PAKET: roomDir,
        CALISMA_PUBLIC_PAKET: join(tmp, "public"),
        CALISMA_RAPOR_DIZIN: join(tmp, "reports"),
      },
      encoding: "utf8",
    });
    expect(failNode.status).toBe(1);
    const stamp = new Date().toISOString().slice(0, 10);
    expect(existsSync(join(tmp, "reports", `calisma-odasi-${stamp}.json`))).toBe(true);
    expect(existsSync(join(tmp, "reports", `calisma-odasi-${stamp}.md`))).toBe(true);

    const isolated = spawnSync(process.execPath, ["scripts/calisma-odasi-denetle.mjs"], {
      env: {
        ...process.env,
        CALISMA_PAKET: roomDir,
        CALISMA_PUBLIC_PAKET: join(tmp, "public"),
        CALISMA_RAPOR_DIZIN: "",
      },
      encoding: "utf8",
    });
    expect(isolated.status).toBe(1);
    expect(existsSync(join(roomDir, "denetim", `calisma-odasi-${stamp}.json`))).toBe(true);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

it("warns and fails commit gate when room manifest changes without unit packages", () => {
  const missing = spawnSync("sh", ["scripts/calisma-odasi-kapisi.sh", "src/data/calisma-odasi/anadolu-aof--hareketli-grafik-tasarimi.json"], {
    encoding: "utf8",
  });
  expect(missing.status).toBe(1);
  expect(missing.stderr).toContain("calisma-odasi-kapisi: UYARI:");

  const complete = spawnSync(
    "sh",
    [
      "scripts/calisma-odasi-kapisi.sh",
      "src/data/calisma-odasi/anadolu-aof--hareketli-grafik-tasarimi.json",
      "public/calisma/anadolu-aof/hareketli-grafik-tasarimi/unite-01.json",
    ],
    { encoding: "utf8" },
  );
  expect(complete.status).toBe(0);
});
