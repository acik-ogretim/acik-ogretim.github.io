import { describe, expect, it } from "vitest";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { refreshInventoryVideos } from "../durum-uret.mjs";
import { connect, mergeVideo, nativeReceiptVideos, syncProgramPlaylists, videoExamSlot, videoId } from "../medya-bagla.mjs";
describe("published media connections", () => {
  it("links only exact public program and shared playlists, then stays idempotent", () => {
    const root = mkdtempSync(join(tmpdir(), "program-playlists-"));
    try {
      const registry = join(root, "data/yayin");
      mkdirSync(registry, { recursive: true });
      const universities = join(root, "data/universities.json");
      writeFileSync(universities, JSON.stringify([{ id: "uni", departments: [
        { id: "program", name: "Program" },
        { id: "ortak" },
        { id: "other", youtubePlaylistId: "stale" },
      ] }, { id: "different", departments: [{ id: "program", youtubePlaylistId: "PLverified" }] }]));
      writeFileSync(join(registry, "oynatma-listeleri.json"), JSON.stringify({ listeler: [
        { kurum: "uni", tur: "bolum", bolum: "program", id: "PLprogram", mevcut: { gizlilik: "public" } },
        { kurum: "uni", tur: "ortak", id: "PLcommon", mevcut: { gizlilik: "public" } },
        { kurum: "uni", tur: "bolum", bolum: "other", id: "PLprivate", mevcut: { gizlilik: "private" } },
      ] }));
      expect(syncProgramPlaylists(root, root)).toBe(2);
      const first = readFileSync(universities, "utf8");
      expect(JSON.parse(first)).toEqual([{ id: "uni", departments: [
        { id: "program", name: "Program", youtubePlaylistId: "PLprogram" },
        { id: "ortak", youtubePlaylistId: "PLcommon" },
        { id: "other" },
      ] }, { id: "different", departments: [{ id: "program", youtubePlaylistId: "PLverified" }] }]);
      expect(syncProgramPlaylists(root, root)).toBe(2);
      expect(readFileSync(universities, "utf8")).toBe(first);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("accepts matching native receipt and package only, and imports a scoped link once", () => {
    const root = mkdtempSync(join(tmpdir(), "native-receipt-"));
    try {
      const save = (name: string, data: unknown) => {
        const file = join(root, name);
        mkdirSync(resolve(file, ".."), { recursive: true });
        writeFileSync(file, JSON.stringify(data));
      };
      const id = "FSvc29mmbnM";
      const title = "Course Final Özeti";
      const state = { publication_receipt: { type: "course-publication", version: 1, institution: "ata-aof", course: "course", exam: "final", inputDigest: "a".repeat(64) }, ders_id: "course", sinav: "final", video_id: id, video: id, url: `https://youtu.be/${id}`, title, gizlilik: "public", tamam: "2026-12-30T00:00:00Z", acik: "2026-12-30T00:00:00Z" };
      save("data/ata-aof/yayin/youtube/durum/course-final.json", state);
      save("data/ata-aof/yayin/youtube/paket/course-final.json", { title, privacyStatus: "private" });
      expect(nativeReceiptVideos(root)).toEqual([]);
      save("data/ata-aof/yayin/youtube/paket/course-final.json", { title, privacyStatus: "public" });
      save("data/courses/ataturk-aof/example.json", [{ id: "course", name: "Course" }]);
      save("src/data/youtube-videolar.json", { dersler: { "ataturk-aof/other": [{ baslik: "Other", url: "https://youtu.be/invalid" }] } });
      save("src/data/calisma-odasi/course.json", { medyalar: [] });
      save("public/calisma/ataturk-aof/course/manifest.json", { medyalar: [], uniteler: [] });
      expect(nativeReceiptVideos(root, new Set([id]))).toHaveLength(1);
      connect(root, root, "", { receiptIds: [id] });
      const catalog = readFileSync(join(root, "src/data/youtube-videolar.json"), "utf8");
      expect(JSON.parse(catalog).dersler["ataturk-aof/course"]).toEqual([{ baslik: title, url: state.url }]);
      expect(JSON.parse(catalog).dersler["ataturk-aof/other"]).toHaveLength(1);
      const room = JSON.parse(readFileSync(join(root, "src/data/calisma-odasi/course.json"), "utf8"));
      expect(room.medyalar[0]).toMatchObject({ kaynak: id, sure: null, satirlar: [], konuAraliklari: {} });
      connect(root, root, "", { receiptIds: [id] });
      expect(readFileSync(join(root, "src/data/youtube-videolar.json"), "utf8")).toBe(catalog);
      expect(JSON.parse(readFileSync(join(root, "src/data/calisma-odasi/course.json"), "utf8")).medyalar).toHaveLength(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("recognizes existing ids and rejects invalid sources", () => {
    expect(videoId("https://youtu.be/wjR5nBMs6Jo")).toBe("wjR5nBMs6Jo");
    expect(videoId("https://youtu.be/invalid")).toBeNull();
    expect(() => mergeVideo([], { url: "bad", baslik: "Özet" })).toThrow();
  });
  it("keeps an existing video and its transcript when reconnecting", () => {
    const media = [
      {
        tur: "youtube",
        kaynak: "wjR5nBMs6Jo",
        satirlar: [{ m: "Mevcut döküm" }],
      },
    ];
    expect(
      mergeVideo(media, {
        url: "https://youtu.be/wjR5nBMs6Jo",
        baslik: "Özet",
      }),
    ).toBe(media);
    expect(
      mergeVideo([], { url: "https://youtu.be/wjR5nBMs6Jo", baslik: "Özet" }),
    ).toHaveLength(1);
  });
  it("replaces a retired video in the inventory without recomputing unrelated rows", () => {
    const root = mkdtempSync(join(tmpdir(), "inventory-videos-"));
    try {
      const selected = {
        id: "anadolu-aof/turk-dili-i",
        university: "anadolu-aof",
        course: "turk-dili-i",
        videos: [{ url: "https://youtu.be/B_rlU__QXXU", long: false }],
        metrics: { audio: { status: "var", count: 4, total: 4 } },
      };
      const other = { id: "auzef/turk-dili-i", videos: [], metrics: {} };
      const source = {
        rows: [selected, other],
        generated: "2026-12-04T00:00:00Z",
      };
      mkdirSync(join(root, "src/data"), { recursive: true });
      writeFileSync(
        join(root, "src/data/youtube-videolar.json"),
        JSON.stringify({
          dersler: {
            [selected.id]: [
              { baslik: "Vize özeti", url: "https://youtu.be/F-HSY1uzhBc" },
              { baslik: "Eski final", url: "https://youtu.be/B_rlU__QXXU" },
            ],
          },
        }),
      );
      // The regenerated catalogue no longer contains the old inline exclusions.
      writeFileSync(join(root, "src/data/youtube-yayin-disi.json"), JSON.stringify({ [selected.id]: ["B_rlU__QXXU"] }));
      const result = refreshInventoryVideos(root, source, [selected.id]);
      expect(result.rows[0].videos).toEqual([
        { url: "https://youtu.be/F-HSY1uzhBc", long: false },
      ]);
      expect(result.rows[0].metrics.audio).toEqual(selected.metrics.audio);
      expect(result.rows[0].metrics.shortVideo.count).toBe(1);
      expect(result.rows[1]).toBe(other);
      expect(result.generated).toBe(source.generated);
      expect(() =>
        refreshInventoryVideos(root, source, ["missing/course"]),
      ).toThrow("missing/course");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("auto-purges newly excluded videos from unrequested inventory rows during partial refresh", () => {
    const root = mkdtempSync(join(tmpdir(), "inventory-auto-purge-"));
    try {
      const requested = {
        id: "anadolu-aof/tipografi",
        university: "anadolu-aof",
        course: "tipografi",
        videos: [],
        metrics: {},
      };
      const staleExcludedRow = {
        id: "auzef/yabanci-dil-i",
        university: "auzef",
        course: "yabanci-dil-i",
        videos: [{ url: "https://youtu.be/s8fLdsvEGr0", long: false }],
        metrics: { shortVideo: { status: "var", count: 1, total: null } },
      };
      const untouchedRow = {
        id: "auzef/oyun-ve-oyun-terapisi",
        university: "auzef",
        course: "oyun-ve-oyun-terapisi",
        videos: [{ url: "https://youtu.be/KeepVideo01", long: false }],
        metrics: {},
      };
      mkdirSync(join(root, "src/data"), { recursive: true });
      writeFileSync(
        join(root, "src/data/youtube-videolar.json"),
        JSON.stringify({
          dersler: {
            [requested.id]: [
              { baslik: "Tipografi Vize Özeti", url: "https://youtu.be/TipoVize001" },
            ],
          },
        }),
      );
      writeFileSync(
        join(root, "src/data/youtube-yayin-disi.json"),
        JSON.stringify({
          "auzef/yabanci-dil-i": ["s8fLdsvEGr0"],
        }),
      );
      const result = refreshInventoryVideos(
        root,
        { rows: [requested, staleExcludedRow, untouchedRow], generated: "2026-12-20T00:00:00Z" },
        [requested.id],
      );
      expect(result.rows[0].videos).toEqual([
        { url: "https://youtu.be/TipoVize001", long: false },
      ]);
      expect(result.rows[1].videos).toEqual([]);
      expect(result.rows[1].metrics.shortVideo.count).toBe(0);
      expect(result.rows[2]).toBe(untouchedRow);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("preserves unknown verified links and transcripts while blocking stale slot overwrites and excluded IDs", () => {
    expect(videoExamSlot("Tipografi Vize Özeti (1-4. Ünite)")).toBe("vize");
    expect(videoExamSlot("Tipografi Final Özeti (5-8. Ünite)")).toBe("final");
    expect(videoExamSlot("Sosyolojiye Giriş Uzun Konu Anlatımı")).toBe("uzun-anlatim");
    expect(videoExamSlot("Sosyolojiye Giriş Konu Anlatımı (1-7. Ünite)")).toBe("uzun-anlatim");
    expect(videoExamSlot("Soru Çözümü")).toBe("soru-cozum");

    const dir = mkdtempSync(join(tmpdir(), "medya-bagla-guard-"));
    try {
      const root = join(dir, "portal");
      const prod = join(dir, "prod");
      const content = join(dir, "content");
      mkdirSync(join(root, "src/data/calisma-odasi"), { recursive: true });
      mkdirSync(join(root, "data/calisma-odasi-medya"), { recursive: true });
      mkdirSync(join(root, "data/courses/ataturk-aof"), { recursive: true });
      mkdirSync(join(root, "data/courses/anadolu-aof"), { recursive: true });
      mkdirSync(join(root, "public/calisma/ataturk-aof/yabanci-dil-i"), { recursive: true });
      mkdirSync(join(root, "public/calisma/auzef/yabanci-dil-i"), { recursive: true });
      mkdirSync(join(prod, "data/ata-aof/yayin/youtube"), { recursive: true });
      mkdirSync(join(content, "dersler/GIT101U/youtube"), { recursive: true });
      mkdirSync(join(content, "dersler/OUT999U/youtube"), { recursive: true });

      writeFileSync(
        join(root, "data/courses/ataturk-aof/ortak.json"),
        JSON.stringify([
          { id: "yabanci-dil-i", name: "Yabancı Dil I" },
          { id: "genel-sanat-tarihi", name: "Genel Sanat Tarihi" },
        ]),
      );
      writeFileSync(
        join(root, "data/courses/anadolu-aof/gorsel.json"),
        JSON.stringify([{ id: "tipografi", name: "Tipografi" }]),
      );

      // Existing verified catalog:
      // 1) Unknown AUZEF course with playlist & chapters (not in legacy ATA/Anadolu dirs)
      // 2) ATA Genel Sanat Tarihi already has a verified NEW vize + final with chapters
      // 3) ATA Yabancı Dil I has verified vize + excluded old vize
      const verifiedUnknown = {
        baslik: "Oyun ve Oyun Terapisi Final Özeti",
        url: "https://youtu.be/OyunFin0001",
        liste: "https://www.youtube.com/playlist?list=PLJDi3I88lT6E",
        bolumler: [{ sn: 0, baslik: "Giriş" }],
      };
      const verifiedAtaVize = {
        baslik: "Genel Sanat Tarihi Vize Özeti (1-7. Ünite)",
        url: "https://youtu.be/NewAtaVz001",
        liste: "https://www.youtube.com/playlist?list=PLXU9KNWAQlSM",
        bolumler: [{ sn: 0, baslik: "Giriş" }, { sn: 120, baslik: "Ü1 Sanat" }],
      };
      const verifiedAtaFinal = {
        baslik: "Genel Sanat Tarihi Final Özeti (8-14. Ünite)",
        url: "https://youtu.be/CLJDPFRhhIE",
        liste: "https://www.youtube.com/playlist?list=PLXU9KNWAQlSM",
        bolumler: [{ sn: 0, baslik: "Giriş" }],
      };
      writeFileSync(
        join(root, "src/data/youtube-videolar.json"),
        JSON.stringify({
          kanal: "https://www.youtube.com/channel/UCFSz4a3TQBJDacNCWhB6GTw",
          dersler: {
            "auzef/oyun-ve-oyun-terapisi": [verifiedUnknown],
            "ataturk-aof/genel-sanat-tarihi": [verifiedAtaVize, verifiedAtaFinal],
            "ataturk-aof/yabanci-dil-i": [
              { baslik: "Eski Vize", url: "https://youtu.be/8Wm2ToO3Myc" },
              {
                baslik: "Yabancı Dil I Vize Özeti",
                url: "https://youtu.be/xTWyq08rANw",
                liste: "https://www.youtube.com/playlist?list=PLG1Y3DdP163g",
                bolumler: [{ sn: 0, baslik: "Giriş" }],
              },
            ],
          },
        }),
      );
      writeFileSync(
        join(root, "src/data/youtube-yayin-disi.json"),
        JSON.stringify({
          "ataturk-aof/yabanci-dil-i": ["8Wm2ToO3Myc"],
          "auzef/yabanci-dil-i": ["bfxWrHn4of8", "R-zUhHODnVk"],
        }),
      );

      // Legacy ATA files try to re-add excluded 8Wm2ToO3Myc and stale vize OldAtaVz999 + out-of-scope slug
      writeFileSync(
        join(prod, "data/ata-aof/yayin/youtube/grafik-idler.json"),
        JSON.stringify({
          "yabanci-dil-i": "8Wm2ToO3Myc",
          "genel-sanat-tarihi": "OldAtaVz999",
          "kapsam-disi-ders": "OutScope001",
        }),
      );
      writeFileSync(
        join(prod, "data/ata-aof/yayin/youtube/baglantilar.md"),
        "- Yabancı Dil I: https://youtu.be/8Wm2ToO3Myc\n- Genel Sanat Tarihi: https://youtu.be/OldAtaVz999\n",
      );

      // Legacy Anadolu paket.json: one valid new course, one out-of-scope course
      writeFileSync(
        join(content, "dersler/GIT101U/youtube/paket.json"),
        JSON.stringify({
          slug: "tipografi",
          video_id: "TipoVize001",
          title: "Tipografi Vize Özeti",
        }),
      );
      writeFileSync(
        join(content, "dersler/OUT999U/youtube/paket.json"),
        JSON.stringify({
          slug: "olmayan-ders",
          video_id: "NoCourse001",
          title: "Olmayan Ders Vize Özeti",
        }),
      );

      // Existing contract, room, and manifest containing verified timed lines + excluded IDs
      writeFileSync(
        join(root, "data/calisma-odasi-medya/yabanci-dil-i.json"),
        JSON.stringify({
          v: 1,
          uni: "ataturk-aof",
          ders: "yabanci-dil-i",
          medyalar: [
            { id: "youtube-8Wm2ToO3Myc", tur: "youtube", kaynak: "8Wm2ToO3Myc" },
            {
              id: "youtube-xTWyq08rANw",
              tur: "youtube",
              kaynak: "xTWyq08rANw",
              dokum: "medya/xTWyq08rANw.json",
            },
            { id: "ses-1", tur: "ses", kaynak: "https://medya.zeki.website/u1.mp3" },
          ],
        }),
      );
      writeFileSync(
        join(root, "data/calisma-odasi-medya/auzef--yabanci-dil-i.json"),
        JSON.stringify({
          v: 1,
          uni: "auzef",
          ders: "yabanci-dil-i",
          medyalar: [{ id: "youtube-bfxWrHn4of8", tur: "youtube", kaynak: "bfxWrHn4of8" }],
        }),
      );
      writeFileSync(
        join(root, "src/data/calisma-odasi/yabanci-dil-i.json"),
        JSON.stringify({
          uni: "ataturk-aof",
          ders: "yabanci-dil-i",
          medyalar: [
            { id: "youtube-8Wm2ToO3Myc", tur: "youtube", kaynak: "8Wm2ToO3Myc", satirlar: [] },
            {
              id: "youtube-xTWyq08rANw",
              tur: "youtube",
              kaynak: "xTWyq08rANw",
              sure: 1800,
              satirlar: [{ b: 0, s: 5, m: "Korunan döküm" }],
              konuAraliklari: { "1.1": { ilk: 0, say: 1 } },
            },
          ],
        }),
      );
      writeFileSync(
        join(root, "public/calisma/ataturk-aof/yabanci-dil-i/manifest.json"),
        JSON.stringify({
          uni: "ataturk-aof",
          ders: "yabanci-dil-i",
          medyalar: [
            { id: "youtube-8Wm2ToO3Myc", tur: "youtube", kaynak: "8Wm2ToO3Myc" },
            { id: "youtube-xTWyq08rANw", tur: "youtube", kaynak: "xTWyq08rANw", sure: 1800 },
          ],
        }),
      );
      writeFileSync(
        join(root, "public/calisma/auzef/yabanci-dil-i/manifest.json"),
        JSON.stringify({
          uni: "auzef",
          ders: "yabanci-dil-i",
          medyalar: [{ id: "youtube-R-zUhHODnVk", tur: "youtube", kaynak: "R-zUhHODnVk" }],
        }),
      );

      connect(root, prod, content);

      const savedCatalog = JSON.parse(
        readFileSync(join(root, "src/data/youtube-videolar.json"), "utf8"),
      );
      // Unknown AUZEF course preserved verbatim
      expect(savedCatalog.dersler["auzef/oyun-ve-oyun-terapisi"]).toEqual([verifiedUnknown]);
      // Verified ATA vize + final preserved without stale OldAtaVz999 duplicate
      expect(savedCatalog.dersler["ataturk-aof/genel-sanat-tarihi"]).toEqual([
        verifiedAtaVize,
        verifiedAtaFinal,
      ]);
      // Excluded 8Wm2ToO3Myc removed and never re-added; verified xTWyq08rANw chapters/playlist kept
      expect(savedCatalog.dersler["ataturk-aof/yabanci-dil-i"]).toEqual([
        {
          baslik: "Yabancı Dil I Vize Özeti",
          url: "https://youtu.be/xTWyq08rANw",
          liste: "https://www.youtube.com/playlist?list=PLG1Y3DdP163g",
          bolumler: [{ sn: 0, baslik: "Giriş" }],
        },
      ]);
      // Valid new course added; out-of-scope courses rejected
      expect(savedCatalog.dersler["anadolu-aof/tipografi"]).toEqual([
        { baslik: "Tipografi Vize Özeti", url: "https://youtu.be/TipoVize001" },
      ]);
      expect(savedCatalog.dersler["ataturk-aof/kapsam-disi-ders"]).toBeUndefined();
      expect(savedCatalog.dersler["anadolu-aof/olmayan-ders"]).toBeUndefined();

      // Contract, room, and manifest pruned excluded IDs while preserving verified transcript & audio
      const ataContract = JSON.parse(
        readFileSync(join(root, "data/calisma-odasi-medya/yabanci-dil-i.json"), "utf8"),
      );
      expect(ataContract.medyalar.map((m: { kaynak: string }) => m.kaynak)).toEqual([
        "xTWyq08rANw",
        "https://medya.zeki.website/u1.mp3",
      ]);
      expect(ataContract.medyalar[0].dokum).toBe("medya/xTWyq08rANw.json");

      const auzefContract = JSON.parse(
        readFileSync(join(root, "data/calisma-odasi-medya/auzef--yabanci-dil-i.json"), "utf8"),
      );
      expect(auzefContract.medyalar).toEqual([]);

      const ataRoom = JSON.parse(
        readFileSync(join(root, "src/data/calisma-odasi/yabanci-dil-i.json"), "utf8"),
      );
      expect(ataRoom.medyalar).toHaveLength(1);
      expect(ataRoom.medyalar[0].satirlar).toEqual([{ b: 0, s: 5, m: "Korunan döküm" }]);

      const ataManifest = JSON.parse(
        readFileSync(join(root, "public/calisma/ataturk-aof/yabanci-dil-i/manifest.json"), "utf8"),
      );
      expect(ataManifest.medyalar.map((m: { kaynak: string }) => m.kaynak)).toEqual([
        "xTWyq08rANw",
      ]);

      const auzefManifest = JSON.parse(
        readFileSync(join(root, "public/calisma/auzef/yabanci-dil-i/manifest.json"), "utf8"),
      );
      expect(auzefManifest.medyalar).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ensures zero excluded video IDs appear anywhere in active portal catalog, contracts, rooms, manifests or durum.json", () => {
    const repoRoot = resolve(import.meta.dirname, "../..");
    const exclusions: Record<string, string[]> = JSON.parse(
      readFileSync(join(repoRoot, "src/data/youtube-yayin-disi.json"), "utf8"),
    );
    const catalog = JSON.parse(
      readFileSync(join(repoRoot, "src/data/youtube-videolar.json"), "utf8"),
    );
    const durum = JSON.parse(
      readFileSync(join(repoRoot, "public/durum.json"), "utf8"),
    );

    for (const [courseKey, bannedIds] of Object.entries(exclusions)) {
      const banned = new Set(bannedIds);
      for (const v of catalog.dersler?.[courseKey] ?? []) {
        expect(banned.has(videoId(v.url) ?? "")).toBe(false);
      }
      const durumRow = (durum.rows ?? []).find((r: { id: string }) => r.id === courseKey);
      for (const v of durumRow?.videos ?? []) {
        expect(banned.has(videoId(v.url) ?? "")).toBe(false);
      }
      const [uni, ders] = courseKey.split("/");
      const fileKey = uni === "ataturk-aof" ? ders : `${uni}--${ders}`;
      for (const rel of [
        join("data/calisma-odasi-medya", `${fileKey}.json`),
        join("src/data/calisma-odasi", `${fileKey}.json`),
        join("public/calisma", uni, ders, "manifest.json"),
      ]) {
        const full = join(repoRoot, rel);
        if (!existsSync(full)) continue;
        const doc = JSON.parse(readFileSync(full, "utf8"));
        for (const m of doc.medyalar ?? []) {
          if (m.tur === "youtube") {
            expect(banned.has(m.kaynak)).toBe(false);
          }
        }
      }
      const calismaDir = join(repoRoot, "public/calisma", uni, ders);
      if (existsSync(calismaDir)) {
        for (const f of readdirSync(calismaDir).filter(
          (x) => x.startsWith("unite-") && x.endsWith(".json"),
        )) {
          const uDoc = JSON.parse(readFileSync(join(calismaDir, f), "utf8"));
          for (const m of uDoc.medyalar ?? []) {
            if (m.tur === "youtube") {
              expect(banned.has(m.kaynak)).toBe(false);
            }
          }
        }
      }
      const icerikFull = join(repoRoot, "data/ders-icerik", uni, `${ders}.json`);
      if (existsSync(icerikFull)) {
        const icerikDoc = JSON.parse(readFileSync(icerikFull, "utf8"));
        for (const v of icerikDoc.videolar ?? []) {
          expect(banned.has(v?.id ?? videoId(v?.url) ?? "")).toBe(false);
        }
      }
    }
    for (const [courseKey, list] of Object.entries(catalog.dersler ?? {})) {
      const slots = (list as Array<{ baslik?: string }>).map((v) =>
        videoExamSlot(v.baslik ?? ""),
      );
      expect(
        slots.filter((s) => s === "vize").length,
        `duplicate vize slot on ${courseKey}`,
      ).toBeLessThanOrEqual(1);
      expect(
        slots.filter((s) => s === "final").length,
        `duplicate final slot on ${courseKey}`,
      ).toBeLessThanOrEqual(1);
    }
    expect(readdirSync(join(repoRoot, "data/calisma-odasi-medya")).length).toBeGreaterThan(50);
  });
});
