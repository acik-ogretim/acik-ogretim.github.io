// The channel catalogue is authoritative for published video metadata; only linked exact IDs are exposed.
const ID = /^[\w-]{11}$/u;
const VIDEO_URL = /(?:youtu\.be\/|v=)([\w-]{11})(?:$|[?&#])/u;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
const DURATION = /^PT(?=\d)(?:\d+H)?(?:\d+M)?(?:\d+S)?$/u;

/** Keep actual introductory public description paragraphs, without copying chapter lists, URLs or tags. */
function excerpt(text) {
  if (typeof text !== "string") return "";
  const parts = text.split(/\r?\n[ \t]*\r?\n/u);
  const result = [];
  let length = 0;
  for (const part of parts) {
    const line = part.replace(/https?:\/\/[^\s]+/gu, "").replace(/\s+/gu, " ").trim();
    if (!line || /^(?:Bölümler|Ders:|Sınav:|Oynatma listesi|Çıkmış soruları|#|\d\d:\d\d)/u.test(line)) break;
    if (length + line.length + result.length > 850) break;
    result.push(line); length += line.length;
    if (result.length === 2) break;
  }
  return result.join(" ");
}

// A channel tag is evidence for a watch page only when its complete term is present in the
// visible verified title/description. Turkish accents and punctuation are normalized, not stemmed.
const keywordKey = (value) => value.toLocaleLowerCase("tr").normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/ı/gu, "i")
  .replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();

/** @param {unknown} tags @param {string} title @param {string} description */
export function supportedVideoKeywords(tags, title, description) {
  if (!Array.isArray(tags)) return [];
  const evidence = " " + keywordKey(title + " " + description) + " ";
  const seen = new Set();
  return tags.flatMap(tag => {
    if (typeof tag !== "string" || !tag.trim()) return [];
    const key = keywordKey(tag);
    if (!key || seen.has(key) || !evidence.includes(" " + key + " ")) return [];
    seen.add(key);
    return [tag.trim()];
  });
}

/** @param {{dersler?: Record<string, {url?: string}[]>, calismaDisi?: Record<string,string[]>}} linked
 * @param {{videolar?: unknown[]}} channel @param {Record<string,string[]>} excluded */
export function projectVideoMetadata(linked, channel, excluded = {}) {
  const eligible = new Set();
  for (const [scope, videos] of Object.entries(linked.dersler ?? {})) {
    for (const video of videos) {
      const id = VIDEO_URL.exec(video.url ?? "")?.[1];
      if (id && ID.test(id) && !(excluded[scope] ?? []).includes(id) && !(linked.calismaDisi?.[scope] ?? []).includes(id)) eligible.add(id);
    }
  }
  const rows = new Map();
  for (const value of channel.videolar ?? []) {
    if (!value || typeof value !== "object") continue;
    const v = /** @type {Record<string,unknown>} */ (value);
    const {id, baslik, yayin, sure, kapak, gizlilik, yukleme, isleme} = v;
    if (typeof id !== "string" || !eligible.has(id) || gizlilik !== "public" || yukleme !== "processed" || (isleme && isleme !== "succeeded")) continue;
    if (typeof baslik !== "string" || !baslik.trim() || typeof yayin !== "string" || !DATE.test(yayin) || !Number.isFinite(Date.parse(yayin)) ||
        typeof sure !== "string" || !DURATION.test(sure) || typeof kapak !== "string" || !kapak.startsWith(`https://i.ytimg.com/vi/${id}/`)) continue;
    const name = baslik.trim();
    const description = excerpt(v.aciklama) || name;
    const keywords = supportedVideoKeywords(v.etiketler, name, description);
    rows.set(id, { name, uploadDate: yayin, duration: sure, thumbnailUrl: kapak, description, ...(keywords.length ? {keywords} : {}) });
  }
  return Object.fromEntries([...rows].sort(([a],[b]) => a.localeCompare(b, "en")));
}
