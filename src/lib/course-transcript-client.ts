import type { Chapter } from "./ders-medyasi";

/** Public, deliberately small projection of the validated source sidecar. */
export function transcriptRows(raw: unknown, expected: number): Chapter[] | null {
  if (!Array.isArray(raw) || !Number.isInteger(expected) || expected <= 0 || raw.length !== expected) return null;
  const rows: Chapter[] = [];
  for (const row of raw) {
    if (!row || typeof row.sec !== "number" || !Number.isFinite(row.sec) || row.sec < 0
      || typeof row.title !== "string" || !row.title.trim() || (rows.length && row.sec < rows.at(-1)!.sec)) return null;
    rows.push({ sec: row.sec, title: row.title });
  }
  return rows;
}
function clock(sec: number): string {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

export function bindCourseTranscripts(root: ParentNode = document): void {
  for (const detail of root.querySelectorAll<HTMLDetailsElement>("[data-transcript-src]")) {
    if (detail.dataset.bound) continue;
    detail.dataset.bound = "1";
    const list = detail.querySelector<HTMLOListElement>("[data-transcript-list]");
    const status = detail.querySelector<HTMLElement>("[data-transcript-status]");
    const retry = detail.querySelector<HTMLButtonElement>("[data-transcript-retry]");
    const src = detail.dataset.transcriptSrc, id = detail.dataset.transcriptVideo;
    const audioId = detail.dataset.transcriptAudioId, audioSrc = detail.dataset.transcriptAudio;
    const videoMediaId = id && /^[\w-]{11}$/.test(id) ? `youtube-${id}` : null;
    const audioMediaId = audioId && /^ses-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(audioId) ? audioId : null;
    const mediaId = videoMediaId ?? audioMediaId;
    let audioUrl: URL | undefined;
    if (audioMediaId && audioSrc) {
      try {
        const url = new URL(audioSrc);
        if (url.origin === "https://medya.zeki.website" && !url.username && !url.password && !url.search && !url.hash && /\.(mp3|m4a)$/i.test(url.pathname)) audioUrl = url;
      } catch { /* Invalid audio never becomes a transcript link. */ }
    }
    const expected = Number(detail.dataset.transcriptCount);
    if (!list || !status || !retry || !src || !mediaId || (videoMediaId && audioMediaId) || (audioMediaId && !audioUrl)) continue;
    let state = "idle";
    const load = async () => {
      if (!detail.open || state === "loading" || state === "done") return;
      state = "loading";
      retry.hidden = true;
      detail.setAttribute("aria-busy", "true");
      status.textContent = "Döküm yükleniyor…";
      try {
        const url = new URL(src, location.origin);
        if (url.origin !== location.origin || !url.pathname.endsWith(`/medya/${mediaId}.json`)) throw new Error();
        const response = await fetch(url);
        if (!response.ok) throw new Error();
        const rows = transcriptRows(await response.json(), expected);
        if (!rows) throw new Error();
        const fragment = document.createDocumentFragment();
        for (const row of rows) {
          const li = document.createElement("li");
          const a = document.createElement("a");
          a.href = audioUrl ? `${audioUrl.href}#t=${Math.floor(row.sec)}` : `https://youtu.be/${id}?t=${Math.floor(row.sec)}`;
          a.target = "_blank"; a.rel = "noopener";
          a.dataset.disBaglanti = "";
          a.className = "flex gap-2 text-sm text-theme hover:underline";
          const time = document.createElement("span");
          time.className = "shrink-0 tabular-nums text-muted-theme";
          time.textContent = clock(row.sec);
          const text = document.createElement("span");
          text.textContent = row.title;
          a.append(time, text); li.append(a); fragment.append(li);
        }
        list.replaceChildren(fragment);
        list.hidden = false;
        state = "done";
        status.textContent = `${rows.length} satır yüklendi.`;
      } catch {
        state = "error";
        status.textContent = "Döküm yüklenemedi. Bağlantını kontrol edip tekrar dene.";
        retry.hidden = false;
      } finally {
        detail.setAttribute("aria-busy", "false");
      }
    };
    detail.addEventListener("toggle", () => { if (detail.open && state === "idle") void load(); });
    retry.addEventListener("click", () => void load());
    if (detail.open) void load();
  }
}
