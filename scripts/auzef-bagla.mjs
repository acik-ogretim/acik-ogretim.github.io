// Import existing AUZEF outputs and optionally publish their unchanged media to the media host.
import {
  existsSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  createReadStream,
} from "node:fs";
import { join, resolve, relative } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { slugify } from "./utils/sync-core.ts";
import * as he from "he";
export const audioUnit = (name) =>
  /^Unite_(\d+)_(?:Ozet_Podcast|Podcast_(?:Gemini_)?Audio)\.mp3$/.exec(
    name,
  )?.[1]
    ? Number(/^Unite_(\d+)/.exec(name)[1])
    : null;
export function assetTitle(name) {
  const exam = /Final/i.test(name) ? "Final" : /Vize/i.test(name) ? "Vize" : "";
  if (/Soru_Cozumu/i.test(name)) return `${exam} soru çözümü`.trim();
  const range = /^Unite_(\d+)_(\d+)_/.exec(name);
  if (range) return `${Number(range[1])}-${Number(range[2])}. üniteler özeti`;
  const unit = audioUnit(name.replace(/\.mp4$/, ".mp3"));
  if (unit)
    return /Ozet/i.test(name)
      ? `Ünite ${unit} özeti`
      : `Uzun anlatım · Ünite ${unit}`;
  return exam ? `${exam} özeti` : "Ders anlatımı";
}
const read = (p, fallback = {}) =>
  existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback;
const list = (p) => (existsSync(p) ? readdirSync(p) : []);
export const normalizeQuestionText = (text) =>
  he
    .decode(String(text ?? "").replace(/<[^>]*>/g, " "))
    .replace(/[.…]{2,}/g, "...")
    .replace(/\s+/g, " ")
    .trim();
export const isRichExplanation = (explanation) => {
  const text = String(explanation ?? "").trim();
  return (
    text.length >= 60 &&
    !text.includes("kapsamında doğru cevap:") &&
    !text.includes("None")
  );
};
const hasQuestionExplanation = (question) =>
  Boolean(
    String(question?.explanation ?? "")
      .replace(/<[^>]*>|&nbsp;/g, "")
      .trim(),
  );
/** @param {string} root
 * @param {Record<string, Array<{text: string, explanation: string}>> | Map<string, Array<{text: string, explanation: string}>> | null} incomingByCourse */
export function mergeAuzefExplanations(root, incomingByCourse = null) {
  const questionRoot = join(root, "data/questions/auzef");
  const updated = [];
  const incomingMap =
    incomingByCourse instanceof Map
      ? incomingByCourse
      : incomingByCourse && typeof incomingByCourse === "object"
        ? new Map(Object.entries(incomingByCourse))
        : new Map();
  const slugs = new Set([
    ...list(questionRoot)
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -5)),
    ...incomingMap.keys(),
  ]);
  for (const slug of [...slugs].sort()) {
    const questionPath = join(questionRoot, `${slug}.json`);
    if (!existsSync(questionPath)) continue;
    const questions = read(questionPath, []);
    if (!Array.isArray(questions)) continue;
    const incomingList = incomingMap.get(slug);
    const explanations = new Map();
    if (Array.isArray(incomingList)) {
      for (const item of incomingList) {
        const key = normalizeQuestionText(item?.text);
        const explanation = String(item?.explanation ?? "").trim();
        if (key && isRichExplanation(explanation) && !explanations.has(key)) {
          explanations.set(key, explanation);
        }
      }
    }
    let added = 0;
    let cleaned = 0;
    for (const question of questions) {
      const current = String(question?.explanation ?? "").trim();
      if (
        current &&
        (current.includes("kapsamında doğru cevap:") || current === "None")
      ) {
        delete question.explanation;
        cleaned++;
      }
      if (hasQuestionExplanation(question)) continue;
      const explanation = explanations.get(
        normalizeQuestionText(question?.text),
      );
      if (explanation) {
        question.explanation = explanation;
        added++;
      }
    }
    if (added > 0 || cleaned > 0) {
      writeFileSync(questionPath, JSON.stringify(questions, null, 2) + "\n");
      const explained = questions.filter(hasQuestionExplanation).length;
      updated.push({ slug, added, explained, total: questions.length });
      console.log(
        `${slug}: +${added} soru açıklaması eşitlendi (${explained}/${questions.length})`,
      );
    }
  }
  return updated;
}
export const hasPackagedStudyTopics = (room) =>
  Array.isArray(room?.konular) &&
  room.konular.some(
    (k) =>
      (k?.sayfa ?? 0) > 0 ||
      Boolean(k?.calisma && Object.keys(k.calisma).length > 0) ||
      /^\d+\.\d+\.\d+/.test(String(k?.no ?? "")),
  );
export async function importAuzef(root, source, upload = false) {
  mergeAuzefExplanations(root);
  const exclusions = read(join(root, "src/data/youtube-yayin-disi.json"), {});
  const project = join(source, "data/projects/auzeff_child_development");
  const catalog = read(
    join(root, "data/courses/auzef/cocuk-gelisimi.json"),
    [],
  );
  const manifest = read(join(project, "project_manifest.json"));
  const folders = new Map();
  for (const c of Object.values(manifest.courses ?? {})) {
    const entry = c.categories?.["01_raw_textbooks"]?.find((x) =>
      x.name.endsWith("_Ders_Notu.txt"),
    );
    const course = catalog.find((x) => slugify(x.name) === slugify(c.title));
    if (entry && course)
      folders.set(course.id, {
        course,
        folder: resolve(project, entry.relative_path, "../.."),
      });
  }
  for (const folder of list(project)) {
    const course = catalog.find(
      (x) => slugify(x.name) === slugify(folder.replaceAll("_", " ")),
    );
    if (course && existsSync(join(project, folder, "01_raw_textbooks")))
      folders.set(course.id, { course, folder: join(project, folder) });
  }
  const assets = [];
  for (const [slug, { course, folder }] of folders) {
    const key = `auzef--${slug}`,
      units = [],
      topics = [];
    const roomPath = join(root, "src/data/calisma-odasi", `${key}.json`);
    const room = read(roomPath, {
      uni: "auzef",
      ders: slug,
      uretim: new Date().toISOString().slice(0, 10),
      uniteler: [],
      konular: [],
      kavramlar: [],
      sorular: {},
      medyalar: [],
    });
    const questionFile = read(
      join(root, `data/questions/auzef/${slug}.json`),
      [],
    );
    for (const f of list(join(folder, "01_raw_textbooks"))
      .filter((f) => /^Unite_\d+_Ders_Notu\.txt$/.test(f))
      .sort()) {
      const n = Number(/^Unite_(\d+)/.exec(f)[1]);
      const text = readFileSync(
        join(folder, "01_raw_textbooks", f),
        "utf8",
      ).trim();
      if (!text) continue;
      const no = `${n}.1`;
      units.push({
        no: n,
        baslik: `${course.name} · Ünite ${n}`,
        konular: [no],
      });
      const scriptFiles = list(join(folder, "06_podcast_scripts")).filter((x) =>
        new RegExp(
          `^Unite_0?${n}_Podcast(?:_Gemini)?(?:_Script)?\\.json$`,
        ).test(x),
      );
      const script = scriptFiles.length
        ? read(join(folder, "06_podcast_scripts", scriptFiles[0]))
        : {};
      const narration = (script.sequences ?? [])
        .flatMap((s) => s.dialogues ?? [])
        .map((d) => `${d.speaker}: ${d.text}`)
        .join("\n\n");
      topics.push({
        no,
        unite: n,
        sayfa: 0,
        baslik: `Ünite ${n}`,
        metin: text,
        html: text
          .split(/\n\s*\n/)
          .map((p) => `<p>${he.escape(p).replaceAll("\n", "<br/>")}</p>`)
          .join("\n"),
        ...(narration ? { anlatim: narration } : {}),
      });
      room.sorular[n] = questionFile
        .filter((q) => q.unitNumber === n)
        .map((q) => String(q.id));
    }
    if (!topics.length && !hasPackagedStudyTopics(room)) continue;
    if (!hasPackagedStudyTopics(room)) {
      room.uniteler = units;
      room.konular = topics;
    }
    const excludedSet = new Set(exclusions[`auzef/${slug}`] ?? []);
    if (excludedSet.size > 0 && Array.isArray(room.medyalar)) {
      room.medyalar = room.medyalar.filter(
        (m) => m.tur !== "youtube" || !excludedSet.has(m.kaynak),
      );
    }
    const contractPath = join(root, "data/calisma-odasi-medya", `${key}.json`);
    const contract = read(contractPath, {
      v: 1,
      uni: "auzef",
      ders: slug,
      medyalar: [],
      dosyalar: [],
    });
    if (excludedSet.size > 0 && Array.isArray(contract.medyalar)) {
      contract.medyalar = contract.medyalar.filter(
        (m) => m.tur !== "youtube" || !excludedSet.has(m.kaynak),
      );
    }
    for (const [dir, extension] of [
      ["07_podcast_audios", ".mp3"],
      ["08_podcast_videos", ".mp4"],
    ])
      for (const f of list(join(folder, dir)).filter((f) =>
        f.endsWith(extension),
      )) {
        const local = join(folder, dir, f);
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(local)) hash.update(chunk);
        const name = `${hash.digest("hex").slice(0, 12)}-${slugify(f.slice(0, -extension.length))}${extension}`;
        const path = `auzef/${slug}/${name}`,
          url = `https://medya.zeki.website/${path}`;
        const head = () =>
          execFileSync(
            "curl",
            [
              "-s",
              "-I",
              "--max-time",
              "20",
              "-o",
              "/dev/null",
              "-w",
              "%{http_code}",
              url,
            ],
            { encoding: "utf8" },
          );
        let status = head();
        if (upload && status !== "200") {
          await new Promise((done, fail) => {
            const command = `mkdir -p /home/ubuntu/medya/www/auzef/${slug} && if test -s /home/ubuntu/medya/www/${path}; then cat > /dev/null; else cat > /home/ubuntu/medya/www/${path}.tmp && mv /home/ubuntu/medya/www/${path}.tmp /home/ubuntu/medya/www/${path}; fi`;
            const proc = spawn(
              "bash",
              [resolve(source, "../suru/scripts/oracle/ssh.sh"), "a1", command],
              { stdio: ["pipe", "inherit", "inherit"] },
            );
            createReadStream(local).pipe(proc.stdin);
            proc.stdin.on("error", fail);
            proc.on("error", fail);
            proc.on("exit", (code) =>
              code === 0 ? done() : fail(new Error(`Aktarım başarısız: ${f}`)),
            );
          });
          status = head();
        }
        // Refuse to publish a link until its public object actually exists.
        if (status !== "200") {
          console.warn(`Medya henüz yayında değil: ${path} (${status})`);
          continue;
        }
        const duration = Number(
          execFileSync(
            "ffprobe",
            [
              "-v",
              "error",
              "-show_entries",
              "format=duration",
              "-of",
              "csv=p=0",
              local,
            ],
            { encoding: "utf8" },
          ).trim(),
        );
        const kind = /Soru_Cozumu/i.test(f)
          ? "soru-cozum"
          : /Ozet|Vize|Final/i.test(f)
            ? "kisa-ozet"
            : "uzun-anlatim";
        const asset = {
          id: name.slice(0, -4),
          tur: extension === ".mp3" ? "ses" : "video",
          cesit: kind,
          baslik: assetTitle(f),
          kaynak: url,
          sure: duration,
          ...(audioUnit(f) ? { unite: audioUnit(f) } : {}),
        };
        const destination =
          extension === ".mp3" ? contract.medyalar : (contract.dosyalar ??= []);
        const previous = destination.find((m) => m.kaynak === url);
        if (previous) Object.assign(previous, asset);
        else destination.push(asset);
        if (extension === ".mp3") {
          const previousRoom = room.medyalar.find((m) => m.kaynak === url);
          if (previousRoom) {
            Object.assign(previousRoom, asset);
            previousRoom.konuAraliklari ??= {};
          } else
            room.medyalar.push({ ...asset, satirlar: [], konuAraliklari: {} });
        }
        assets.push({ course: slug, source: relative(source, local), url });
        console.log(`${slug}: ${f} bağlandı`);
      }
    mkdirSync(join(root, "data/calisma-odasi-medya"), { recursive: true });
    mkdirSync(join(root, "src/data/calisma-odasi"), { recursive: true });
    writeFileSync(contractPath, JSON.stringify(contract, null, 1) + "\n");
    writeFileSync(roomPath, JSON.stringify(room) + "\n");
    console.log(`${slug}: ${topics.length} ünite, ${room.medyalar.length} ses`);
  }
  mkdirSync(join(root, "data/uretim-baglantilari"), { recursive: true });
  writeFileSync(
    join(root, "data/uretim-baglantilari/auzef.json"),
    JSON.stringify(assets, null, 1) + "\n",
  );
  return assets;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const root = resolve(import.meta.dirname, "..");
  const source = resolve(root, process.env.URETIM_DIZINI ?? "../auzeff-tui");
  if (process.argv.includes("--yalniz-soru")) {
    mergeAuzefExplanations(root);
  } else {
    await importAuzef(root, source, process.argv.includes("--yukle"));
  }
}
