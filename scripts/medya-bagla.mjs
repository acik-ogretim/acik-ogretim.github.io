// Connect already published video ids. Never uploads or regenerates media.
import {
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { planTranscriptImports, applyTranscriptImports } from "./lib/medya-dokum-aktar.mjs";
import { projectVideoMetadata } from "./lib/video-seo-projection.mjs";
export const videoId = (url) =>
  /(?:youtu\.be\/|v=)([\w-]{11})(?:$|[?&#])/.exec(url ?? "")?.[1] ?? null;
const isValidId = (id) => typeof id === "string" && /^[\w-]{11}$/.test(id);
export function videoExamSlot(title) {
  const t = String(title ?? "");
  if (/uzun|konu\s+anlat[ıi]m[ıi]/i.test(t)) return "uzun-anlatim";
  if (/soru/i.test(t)) return "soru-cozum";
  if (/\bfinal\b/i.test(t)) return "final";
  if (/\bvize\b/i.test(t)) return "vize";
  return null;
}
function hasConflictingExamHalf(currentTitle, verifiedTitle) {
  const nextSlot = videoExamSlot(verifiedTitle);
  const prevSlot = videoExamSlot(currentTitle);
  return (
    Boolean(verifiedTitle) &&
    (nextSlot === "vize" || nextSlot === "final") &&
    Boolean(prevSlot) &&
    prevSlot !== nextSlot
  );
}
export function mergeVideo(media, video) {
  const id = videoId(video.url);
  if (!id) throw new Error(`Geçersiz YouTube bağlantısı: ${video.url}`);
  const existing = media.find((x) => x.tur === "youtube" && x.kaynak === id);
  if (existing) {
    if (hasConflictingExamHalf(existing.baslik, video.baslik)) {
      return media.map((x) =>
        x === existing ? { ...x, baslik: video.baslik } : x,
      );
    }
    return media;
  }
  return [
    ...media,
    {
      id: `youtube-${id}`,
      tur: "youtube",
      cesit: /uzun|konu\s+anlat[ıi]m[ıi]/i.test(video.baslik)
        ? "uzun-anlatim"
        : /soru/i.test(video.baslik)
          ? "soru-cozum"
          : "kisa-ozet",
      baslik: video.baslik,
      kaynak: id,
    },
  ];
}
// Derive public program links from the canonical production playlist registry.
export function syncProgramPlaylists(root, production) {
  const path = join(root, "data/universities.json");
  const registryPath = join(production, "data/yayin/oynatma-listeleri.json");
  if (!existsSync(path) || !existsSync(registryPath)) return 0;
  const registry = JSON.parse(readFileSync(registryPath, "utf8"));
  if (!Array.isArray(registry.listeler)) throw new Error("Invalid playlist registry");
  const links = new Map();
  const nonPublic = new Set();
  for (const entry of registry.listeler) {
    const department = entry.tur === "ortak" ? "ortak" :
      entry.tur === "bolum" ? entry.bolum : null;
    if (!department || !entry.kurum || !/^[A-Za-z0-9_-]+$/.test(entry.id ?? "")) continue;
    const key = `${entry.kurum}/${department}`;
    if (entry.mevcut?.gizlilik !== "public") {
      if (["private", "unlisted"].includes(entry.mevcut?.gizlilik)) nonPublic.add(key);
      continue;
    }
    if (links.has(key) && links.get(key) !== entry.id) throw new Error(`Duplicate playlist: ${key}`);
    links.set(key, entry.id);
  }
  const raw = readFileSync(path, "utf8");
  const universities = JSON.parse(raw);
  let count = 0;
  for (const university of universities) {
    for (const department of university.departments ?? []) {
      const id = links.get(`${university.id}/${department.id}`);
      if (id) {
        department.youtubePlaylistId = id;
        count++;
      } else if (nonPublic.has(`${university.id}/${department.id}`)) {
        delete department.youtubePlaylistId;
      }
    }
  }
  const next = JSON.stringify(universities, null, 4) + "\n";
  if (next !== raw) writeFileSync(path, next);
  return count;
}

// Only completed, public, matching publication receipts and packages qualify.
export function nativeReceiptVideos(production, allowedIds) {
  if (!production) return [];
  const found = [];
  for (const [dir, uni] of [["ata-aof", "ataturk-aof"], ["ataturk-aof", "ataturk-aof"], ["anadolu-aof", "anadolu-aof"], ["auzef", "auzef"], ["ankuzef", "ankuzef"]]) {
    const base = join(production, "data", dir, "yayin/youtube");
    const states = join(base, "durum");
    if (!existsSync(states)) continue;
    for (const file of readdirSync(states).filter((f) => f.endsWith(".json"))) {
      const state = JSON.parse(readFileSync(join(states, file), "utf8"));
      const id = state.video_id;
      if (!isValidId(id) || (allowedIds && !allowedIds.has(id))) continue;
      const receipt = state.publication_receipt;
      const slug = state.ders_id;
      const exam = state.sinav;
      if (receipt?.type !== "course-publication" || receipt.version !== 1 ||
          receipt.institution !== dir || receipt.course !== slug || receipt.exam !== exam ||
          !/^[a-f0-9]{64}$/.test(receipt.inputDigest ?? "") ||
          !/^[a-z0-9-]+$/.test(slug ?? "") || !["vize", "final"].includes(exam) ||
          ![slug + ".json", slug + "-" + exam + ".json"].includes(file) ||
          state.video !== id || videoId(state.url) !== id || state.gizlilik !== "public" ||
          !state.tamam || !state.acik || !Number.isFinite(Date.parse(state.tamam)) ||
          !Number.isFinite(Date.parse(state.acik)) || videoExamSlot(state.title) !== exam) continue;
      const packagePath = join(base, "paket", slug + "-" + exam + ".json");
      if (!existsSync(packagePath)) continue;
      const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
      if (pkg.title !== state.title || pkg.privacyStatus !== "public") continue;
      const playlist = (state.playlist_ids ?? []).find((p) => /^[A-Za-z0-9_-]+$/.test(p) && (pkg.playlistIds ?? []).includes(p));
      found.push({ uni, slug, id, video: { baslik: state.title, url: `https://youtu.be/${id}`, ...(playlist ? { liste: `https://www.youtube.com/playlist?list=${playlist}` } : {}) } });
    }
  }
  return found;
}

export function connect(root, production, content, { receiptIds } = {}) {
  const scoped = receiptIds !== undefined;
  const allowedIds = scoped ? new Set(receiptIds) : undefined;
  if (!scoped) syncProgramPlaylists(root, production);
  const nativeIds = new Map();
  const path = join(root, "src/data/youtube-videolar.json");
  const rawCatalog = readFileSync(path, "utf8");
  const catalogSpace = /^\{\r?\n "(?! )/u.test(rawCatalog) ? 1 : 2;
  const source = JSON.parse(rawCatalog);
  source.dersler ??= {};
  const newlyLinkedIds = new Map();
  const rememberNewLink = (key, id) => {
    let set = newlyLinkedIds.get(key);
    if (!set) {
      set = new Set();
      newlyLinkedIds.set(key, set);
    }
    set.add(id);
  };
  const policyPath = join(root, "src/data/youtube-yayin-disi.json");
  const policy = existsSync(policyPath) ? JSON.parse(readFileSync(policyPath, "utf8")) : {};
  const excluded = (key, id) =>
    !isValidId(id) ||
    (policy[key] ?? []).includes(id) ||
    (source.calismaDisi?.[key] ?? []).includes(id);
  const knownByUni = new Map();
  for (const uni of ["anadolu-aof", "ataturk-aof", "auzef", "ankuzef"]) {
    const uniDir = join(root, "data/courses", uni);
    if (!existsSync(uniDir)) continue;
    const slugs = new Set();
    for (const f of readdirSync(uniDir).filter((x) => x.endsWith(".json"))) {
      const list = JSON.parse(readFileSync(join(uniDir, f), "utf8"));
      for (const c of Array.isArray(list) ? list : []) {
        if (typeof c?.id === "string" && c.id) slugs.add(c.id);
      }
    }
    knownByUni.set(uni, slugs);
  }
  const isAllowedCourse = (uni, slug) => {
    const known = knownByUni.get(uni);
    return !known || known.has(slug);
  };
  const canAppendLegacyVideo = (list, id, title) => {
    if (list.some((v) => videoId(v.url) === id)) return false;
    const slot = videoExamSlot(title);
    if (
      (slot === "vize" || slot === "final") &&
      list.some((v) => videoExamSlot(v.baslik) === slot)
    ) {
      return false;
    }
    return true;
  };
  const grafikIdsPath = production
    ? join(production, "data/ata-aof/yayin/youtube/grafik-idler.json")
    : "";
  const ids =
    grafikIdsPath && existsSync(grafikIdsPath)
      ? { ...JSON.parse(readFileSync(grafikIdsPath, "utf8")) }
      : {};
  const linksPath = production
    ? join(production, "data/ata-aof/yayin/youtube/baglantilar.md")
    : "";
  const links =
    linksPath && existsSync(linksPath) ? readFileSync(linksPath, "utf8") : "";
  const normalize = (s) =>
    s
      .normalize("NFC")
      .toLocaleLowerCase("tr")
      .replace(/[^\p{L}\p{N}]/gu, "");
  const names = new Map();
  const ataCoursesDir = join(root, "data/courses/ataturk-aof");
  if (existsSync(ataCoursesDir))
    for (const f of readdirSync(ataCoursesDir).filter((x) => x.endsWith(".json")))
      for (const c of JSON.parse(
        readFileSync(join(ataCoursesDir, f), "utf8"),
      ))
        names.set(normalize(c.name), c);
  for (const match of links.matchAll(
    /^- ([^:\n]+): (https:\/\/youtu\.be\/[\w-]{11})/gm,
  )) {
    const c = names.get(normalize(match[1]));
    const parsedId = videoId(match[2]);
    if (c && isValidId(parsedId) && !ids[c.id]) ids[c.id] = parsedId;
  }
  if (!scoped) for (const [slug, id] of Object.entries(ids)) {
    const key = `ataturk-aof/${slug}`;
    if (!isAllowedCourse("ataturk-aof", slug) || excluded(key, id)) continue;
    const list = source.dersler[key] ?? [];
    const title = `${[...names.values()].find((c) => c.id === slug)?.name ?? slug} Vize Özeti`;
    if (canAppendLegacyVideo(list, id, title)) {
      list.push({
        baslik: title,
        url: `https://youtu.be/${id}`,
      });
      rememberNewLink(key, id);
    }
    if (list.length > 0) source.dersler[key] = list;
  }
  if (!scoped && content && existsSync(join(content, "dersler")))
    for (const code of readdirSync(join(content, "dersler"))) {
      const p = join(content, "dersler", code, "youtube/paket.json");
      if (!existsSync(p)) continue;
      const pkg = JSON.parse(readFileSync(p, "utf8"));
      if (!isValidId(pkg.video_id) || typeof pkg.slug !== "string" || !pkg.slug)
        continue;
      const key = `anadolu-aof/${pkg.slug}`;
      if (!isAllowedCourse("anadolu-aof", pkg.slug) || excluded(key, pkg.video_id))
        continue;
      const list = source.dersler[key] ?? [];
      const title = pkg.title || `${pkg.slug} Vize Özeti`;
      if (canAppendLegacyVideo(list, pkg.video_id, title)) {
        list.push({
          baslik: title,
          url: `https://youtu.be/${pkg.video_id}`,
        });
        rememberNewLink(key, pkg.video_id);
      }
      if (list.length > 0) source.dersler[key] = list;
    }
  for (const { uni, slug, id, video } of nativeReceiptVideos(production, allowedIds)) {
    const key = `${uni}/${slug}`;
    if (!knownByUni.get(uni)?.has(slug) || excluded(key, id)) continue;
    const list = source.dersler[key] ?? [];
    const same = list.find((v) => videoId(v.url) === id);
    if (same && videoExamSlot(same.baslik) !== videoExamSlot(video.baslik)) continue;
    if (!same && !canAppendLegacyVideo(list, id, video.baslik)) continue;
    if (!same) list.push(video);
    source.dersler[key] = list;
    rememberNewLink(key, id);
    if (!nativeIds.has(key)) nativeIds.set(key, new Set());
    nativeIds.get(key).add(id);
  }
  const writeJsonIfChanged = (targetPath, nextValue, space) => {
    if (existsSync(targetPath)) {
      const prevRaw = readFileSync(targetPath, "utf8");
      try {
        if (JSON.stringify(JSON.parse(prevRaw)) === JSON.stringify(nextValue))
          return;
      } catch {
        /* Overwrite malformed JSON. */
      }
    }
    writeFileSync(
      targetPath,
      (space ? JSON.stringify(nextValue, null, space) : JSON.stringify(nextValue)) + "\n",
    );
  };
  for (const [key, videos] of Object.entries(source.dersler)) {
    if (scoped) continue;
    const filtered = (Array.isArray(videos) ? videos : []).filter(
      (v) => !excluded(key, videoId(v.url)),
    );
    if (filtered.length > 0) source.dersler[key] = filtered;
    else delete source.dersler[key];
  }
  const channelCatalog = production ? join(production, "data/yayin/youtube-katalog.json") : "";
  if (channelCatalog && existsSync(channelCatalog)) {
    const verifiedChannel = JSON.parse(readFileSync(channelCatalog, "utf8"));
    if (Array.isArray(verifiedChannel.videolar)) {
      const metadata = projectVideoMetadata(source, verifiedChannel, policy);
      if (!scoped) source.videoMeta = metadata;
      else {
        // Scoped receipts must not replace metadata for other course videos.
        const selected = {...source.videoMeta};
        for (const row of verifiedChannel.videolar) {
          if (!allowedIds?.has(row?.id)) continue;
          if (metadata[row.id]) selected[row.id] = metadata[row.id];
          else delete selected[row.id];
        }
        if (Object.keys(selected).length) source.videoMeta = selected;
      }
    }
  }
  writeJsonIfChanged(path, source, catalogSpace);
  let count = 0;
  const targetKeys = new Set([
    ...Object.keys(source.dersler),
    ...Object.keys(policy),
    ...Object.keys(source.calismaDisi ?? {}),
  ]);
  for (const key of targetKeys) {
    if (scoped && !nativeIds.has(key)) continue;
    const videos = source.dersler[key] ?? [];
    const addedIds = newlyLinkedIds.get(key) ?? new Set();
    const [uni, ders] = key.split("/");
    if (!uni || !ders) continue;
    const fileKey = uni === "ataturk-aof" ? ders : `${uni}--${ders}`;
    const contractPath = join(
      root,
      "data/calisma-odasi-medya",
      `${fileKey}.json`,
    );
    let contract = null;
    if (existsSync(contractPath) || addedIds.size > 0) {
      contract = existsSync(contractPath)
        ? JSON.parse(readFileSync(contractPath, "utf8"))
        : { v: 1, uni, ders, medyalar: [] };
      contract.medyalar = scoped ? (contract.medyalar ?? []) : (contract.medyalar ?? []).filter(
        (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
      );
      for (const video of videos) {
        const id = videoId(video.url);
        if (scoped && !nativeIds.get(key)?.has(id)) continue;
        const alreadyInContract = contract.medyalar.some(
          (m) => m.tur === "youtube" && m.kaynak === id,
        );
        if (alreadyInContract || addedIds.has(id)) {
          contract.medyalar = mergeVideo(contract.medyalar, video);
        }
      }
      mkdirSync(join(root, "data/calisma-odasi-medya"), { recursive: true });
      writeJsonIfChanged(contractPath, contract, 1);
    }
    const roomPath = join(root, "src/data/calisma-odasi", `${fileKey}.json`);
    if (existsSync(roomPath)) {
      const room = JSON.parse(readFileSync(roomPath, "utf8"));
      room.medyalar = scoped ? (room.medyalar ?? []) : (room.medyalar ?? []).filter(
        (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
      );
      for (const video of videos) {
        const id = videoId(video.url);
        if (scoped && !nativeIds.get(key)?.has(id)) continue;
        if (nativeIds.get(key)?.has(id) && !room.medyalar.some((m) => m.tur === "youtube" && m.kaynak === id)) {
          room.medyalar = mergeVideo(room.medyalar, video).map((m) => m.kaynak === id ? { ...m, sure: null, satirlar: [], konuAraliklari: {} } : m);
        }
        const existingRoomMedia = room.medyalar.find(
          (m) => m.tur === "youtube" && m.kaynak === id,
        );
        if (
          existingRoomMedia &&
          hasConflictingExamHalf(existingRoomMedia.baslik, video.baslik)
        ) {
          existingRoomMedia.baslik = video.baslik;
        }
      }
      writeJsonIfChanged(roomPath, room, 0);
    }
    const calismaDir = join(root, "public/calisma", uni, ders);
    const manifestPath = join(calismaDir, "manifest.json");
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (!scoped && Array.isArray(manifest.medyalar)) {
        manifest.medyalar = manifest.medyalar.filter(
          (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
        );
      }
      if (!scoped && Array.isArray(manifest.uniteler)) {
        for (const u of manifest.uniteler) {
          if (u?.videoId && excluded(key, u.videoId)) u.videoId = null;
        }
      }
      for (const video of videos) {
        const id = videoId(video.url);
        if (scoped && !nativeIds.get(key)?.has(id)) continue;
        if (!Array.isArray(manifest.medyalar)) continue;
        if (nativeIds.get(key)?.has(id) && !manifest.medyalar.some((m) => m.tur === "youtube" && m.kaynak === id)) {
          manifest.medyalar = mergeVideo(manifest.medyalar, video).map((m) => m.kaynak === id ? { ...m, sure: null, konuAraliklari: {} } : m);
        }
        const existingManifestMedia = manifest.medyalar.find(
          (m) => m.tur === "youtube" && m.kaynak === id,
        );
        if (
          existingManifestMedia &&
          hasConflictingExamHalf(existingManifestMedia.baslik, video.baslik)
        ) {
          existingManifestMedia.baslik = video.baslik;
        }
      }
      writeJsonIfChanged(manifestPath, manifest, 0);
    }
    if (!scoped && existsSync(calismaDir)) {
      for (const f of readdirSync(calismaDir).filter(
        (x) => x.startsWith("unite-") && x.endsWith(".json"),
      )) {
        const uPath = join(calismaDir, f);
        const uDoc = JSON.parse(readFileSync(uPath, "utf8"));
        if (Array.isArray(uDoc.medyalar)) {
          uDoc.medyalar = uDoc.medyalar.filter(
            (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
          );
          writeJsonIfChanged(uPath, uDoc, 0);
        }
      }
    }
    const icerikPath = join(root, "data/ders-icerik", uni, `${ders}.json`);
    if (!scoped && existsSync(icerikPath)) {
      const icerik = JSON.parse(readFileSync(icerikPath, "utf8"));
      if (Array.isArray(icerik.videolar)) {
        const filtered = icerik.videolar.filter(
          (v) => !excluded(key, v?.id ?? videoId(v?.url)),
        );
        if (filtered.length > 0) icerik.videolar = filtered;
        else delete icerik.videolar;
        writeJsonIfChanged(icerikPath, icerik, 1);
      }
    }
    if (videos.length > 0) count++;
  }
  console.log(
    `${count} dersin yayımlanmış videosu sözleşmeye ve soru sayfasına bağlandı; yeni yükleme yok.`,
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const root = resolve(import.meta.dirname, "..");
  const production = resolve(root, process.env.URETIM_DIZINI ?? "../auzeff-tui");
  const args = process.argv.slice(2);
  if (args[0] === "--dokum-plan" || args[0] === "--dokum-uygula") {
    if (args.length !== 2) throw new Error("Kullanım: medya-bagla.mjs --dokum-plan <doğrulanmış-envanter.json>");
    const plan = planTranscriptImports(root, production, JSON.parse(readFileSync(resolve(args[1]), "utf8")), mergeVideo);
    console.log(JSON.stringify(plan.report, null, 1));
    if (args[0] === "--dokum-uygula") applyTranscriptImports(plan);
    else if (plan.report.some(x => x.status === "bekle")) process.exitCode = 1;
  } else {
    if (args.length) throw new Error("Bilinmeyen medya-bagla seçeneği");
    connect(root, production, resolve(root, process.env.ICERIK_DIZINI ?? "../anadolu-aof-icerik"));
  }
}
