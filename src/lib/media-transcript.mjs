/** Shared time/text projection for already-published first-party media. */
export function timedTranscriptRows(rows, duration, endTolerance) {
  if (!Number.isFinite(duration) || duration <= 0 || !Array.isArray(rows) || !rows.length) return;
  const tolerance = Math.min(30, Math.max(3, duration * .05));
  const end = endTolerance ?? tolerance;
  if (rows[0]?.bas > tolerance || rows.at(-1)?.bit < duration - end ||
    rows.some((r, i) => !Number.isFinite(r?.bas) || !Number.isFinite(r?.bit) || r.bas < 0 || r.bit <= r.bas ||
      r.bit > duration + 2 || (i > 0 && r.bas < rows[i - 1].bas) || typeof r.metin !== "string" || !r.metin.trim())) return;
  return rows.map(r => ({ sec: r.bas, title: r.metin.trim() }));
}
/** Repair only a demonstrably shared start in an existing production transcript.
 * Every zero-length line must precede a positive interval at the same timestamp.
 * The resulting text is a grouped passage; no new timing or speaker is invented.
 */
export function groupZeroDurationTranscriptRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  const grouped = [], groups = [];
  for (let i = 0; i < rows.length;) {
    const first = rows[i];
    if (!Number.isFinite(first?.bas) || !Number.isFinite(first?.bit) || first.bas < 0 ||
        first.bit < first.bas || typeof first.metin !== "string" || !first.metin.trim() ||
        (i > 0 && first.bas < rows[i - 1].bas)) return;
    if (first.bit > first.bas) { grouped.push({ ...first }); i++; continue; }
    const start = i;
    while (i < rows.length && rows[i].bas === first.bas && rows[i].bit === first.bas) {
      if (typeof rows[i].metin !== "string" || !rows[i].metin.trim()) return;
      i++;
    }
    const next = rows[i];
    if (!next || next.bas !== first.bas || !Number.isFinite(next.bit) ||
        next.bit <= next.bas || typeof next.metin !== "string" || !next.metin.trim()) return;
    const span = rows.slice(start, i + 1);
    const same = (key) => span.every(r => r[key] === span[0][key]);
    grouped.push({ ...next, metin: span.map(r => r.metin).join("\n"),
      konusmaci: same("konusmaci") ? next.konusmaci : "",
      konu: same("konu") ? next.konu : null,
      guven: Math.min(...span.map(r => Number.isFinite(r.guven) ? r.guven : 0)) });
    groups.push({ sourceStart: start, sourceEnd: i, bas: next.bas, bit: next.bit,
      speakers: span.map(r => r.konusmaci ?? "") });
    i++;
  }
  return { rows: grouped, groups };
}
const shaPattern = /^[a-f0-9]{64}$/;
export async function projectionSha(rows) {
  const data = new TextEncoder().encode(JSON.stringify(rows));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}
/** Same public first-party source boundary for audio-only and transcript views. */
export function scopedPublicAudioSource(scope, source) {
  let url;
  try { url = new URL(source); } catch { return false; }
  if (url.origin !== "https://medya.zeki.website" || url.username || url.password || url.search || url.hash ||
    !/\.(mp3|m4a)$/i.test(url.pathname)) return false;
  const [uni, course, extra] = scope.split("/");
  const hostUni = uni === "ataturk-aof" ? "ata-aof" : uni;
  return !!course && !extra && url.pathname.startsWith("/" + hostUni + "/" + course + "/");
}
/** Audio is explicitly scoped to its own URL/id and verified source projection, never a video sidecar. */
export async function ownedAudioTranscript(raw, scope, media) {
  const proof = media?.dokumKaniti;
  if (!proof || media.tur !== "ses" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(media.id ?? "") ||
    !["ses-sha256", "eslesen-uretim-dokumu"].includes(proof.yontem) ||
    proof.ders !== scope || proof.medya !== media.id || proof.url !== media.kaynak ||
    proof.sure !== media.sure || !shaPattern.test(proof.satirSha256 ?? "") ||
    (proof.yontem === "ses-sha256" ? !shaPattern.test(proof.sesSha256 ?? "") : proof.sesSha256 !== undefined) ||
    media.dokum !== "medya/" + media.id + ".json" || raw?.v !== 1 || raw.medya !== media.id ||
    raw.videoId !== undefined) return;
  if (!scopedPublicAudioSource(scope, media.kaynak)) return;
  const rows = timedTranscriptRows(raw.satirlar, media.sure, 2);
  if (!rows || Math.abs(raw.satirlar.at(-1).bit - media.sure) > 2 || await projectionSha(rows) !== proof.satirSha256) return;
  return rows;
}
