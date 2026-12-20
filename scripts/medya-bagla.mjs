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
export const videoId = (url) =>
  /(?:youtu\.be\/|v=)([\w-]{11})(?:$|[?&#])/.exec(url ?? "")?.[1] ?? null;
const isValidId = (id) => typeof id === "string" && /^[\w-]{11}$/.test(id);
export function videoExamSlot(title) {
  const t = String(title ?? "");
  if (/uzun/i.test(t)) return "uzun-anlatim";
  if (/soru/i.test(t)) return "soru-cozum";
  if (/\bfinal\b/i.test(t)) return "final";
  if (/\bvize\b/i.test(t)) return "vize";
  return null;
}
export function mergeVideo(media, video) {
  const id = videoId(video.url);
  if (!id) throw new Error(`Geçersiz YouTube bağlantısı: ${video.url}`);
  const existing = media.find((x) => x.tur === "youtube" && x.kaynak === id);
  return existing
    ? media
    : [
        ...media,
        {
          id: `youtube-${id}`,
          tur: "youtube",
          cesit: /uzun/i.test(video.baslik)
            ? "uzun-anlatim"
            : /soru/i.test(video.baslik)
              ? "soru-cozum"
              : "kisa-ozet",
          baslik: video.baslik,
          kaynak: id,
        },
      ];
}
export function connect(root, production, content) {
  const path = join(root, "src/data/youtube-videolar.json");
  const source = JSON.parse(readFileSync(path, "utf8"));
  source.dersler ??= {};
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
  for (const [slug, id] of Object.entries(ids)) {
    const key = `ataturk-aof/${slug}`;
    if (!isAllowedCourse("ataturk-aof", slug) || excluded(key, id)) continue;
    const list = source.dersler[key] ?? [];
    const title = `${[...names.values()].find((c) => c.id === slug)?.name ?? slug} Vize Özeti`;
    if (canAppendLegacyVideo(list, id, title))
      list.push({
        baslik: title,
        url: `https://youtu.be/${id}`,
      });
    if (list.length > 0) source.dersler[key] = list;
  }
  if (content && existsSync(join(content, "dersler")))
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
      if (canAppendLegacyVideo(list, pkg.video_id, title))
        list.push({
          baslik: title,
          url: `https://youtu.be/${pkg.video_id}`,
        });
      if (list.length > 0) source.dersler[key] = list;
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
    const filtered = (Array.isArray(videos) ? videos : []).filter(
      (v) => !excluded(key, videoId(v.url)),
    );
    if (filtered.length > 0) source.dersler[key] = filtered;
    else delete source.dersler[key];
  }
  writeJsonIfChanged(path, source, 2);
  let count = 0;
  const targetKeys = new Set([
    ...Object.keys(source.dersler),
    ...Object.keys(policy),
    ...Object.keys(source.calismaDisi ?? {}),
  ]);
  for (const key of targetKeys) {
    const videos = source.dersler[key] ?? [];
    const [uni, ders] = key.split("/");
    if (!uni || !ders) continue;
    const fileKey = uni === "ataturk-aof" ? ders : `${uni}--${ders}`;
    const contractPath = join(
      root,
      "data/calisma-odasi-medya",
      `${fileKey}.json`,
    );
    let contract = null;
    if (existsSync(contractPath) || videos.length > 0) {
      contract = existsSync(contractPath)
        ? JSON.parse(readFileSync(contractPath, "utf8"))
        : { v: 1, uni, ders, medyalar: [] };
      contract.medyalar = (contract.medyalar ?? []).filter(
        (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
      );
      for (const video of videos)
        contract.medyalar = mergeVideo(contract.medyalar, video);
      mkdirSync(join(root, "data/calisma-odasi-medya"), { recursive: true });
      writeJsonIfChanged(contractPath, contract, 1);
    }
    const roomPath = join(root, "src/data/calisma-odasi", `${fileKey}.json`);
    if (existsSync(roomPath)) {
      const room = JSON.parse(readFileSync(roomPath, "utf8"));
      room.medyalar = (room.medyalar ?? []).filter(
        (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
      );
      for (const video of videos) {
        const id = videoId(video.url);
        if (
          !room.medyalar.some((m) => m.tur === "youtube" && m.kaynak === id)
        ) {
          const media = contract?.medyalar.find((m) => m.kaynak === id);
          if (media)
            room.medyalar.push({
              ...media,
              sure: null,
              satirlar: [],
              konuAraliklari: {},
            });
        }
      }
      writeJsonIfChanged(roomPath, room, 0);
    }
    const manifestPath = join(root, "public/calisma", uni, ders, "manifest.json");
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (Array.isArray(manifest.medyalar)) {
        manifest.medyalar = manifest.medyalar.filter(
          (m) => m.tur !== "youtube" || !excluded(key, m.kaynak),
        );
      }
      for (const video of videos) {
        const id = videoId(video.url);
        if (
          Array.isArray(manifest.medyalar) &&
          !manifest.medyalar.some((m) => m.tur === "youtube" && m.kaynak === id)
        ) {
          const media = contract?.medyalar.find((m) => m.kaynak === id);
          if (media)
            manifest.medyalar.push({
              ...media,
              sure: null,
              konuAraliklari: {},
            });
        }
      }
      writeJsonIfChanged(manifestPath, manifest, 0);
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
  connect(
    root,
    resolve(root, process.env.URETIM_DIZINI ?? "../auzeff-tui"),
    resolve(root, process.env.ICERIK_DIZINI ?? "../anadolu-aof-icerik"),
  );
}
