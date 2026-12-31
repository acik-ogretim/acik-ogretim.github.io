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
const shaPattern = /^[a-f0-9]{64}$/;
export async function projectionSha(rows) {
  const data = new TextEncoder().encode(JSON.stringify(rows));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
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
  let url;
  try { url = new URL(media.kaynak); } catch { return; }
  if (url.origin !== "https://medya.zeki.website" || url.username || url.password || url.search || url.hash ||
    !/\.(mp3|m4a)$/i.test(url.pathname)) return;
  const [uni, course] = scope.split("/");
  const hostUni = uni === "ataturk-aof" ? "ata-aof" : uni;
  if (!course || !url.pathname.startsWith("/" + hostUni + "/" + course + "/")) return;
  const rows = timedTranscriptRows(raw.satirlar, media.sure, 2);
  if (!rows || Math.abs(raw.satirlar.at(-1).bit - media.sure) > 2 || await projectionSha(rows) !== proof.satirSha256) return;
  return rows;
}
