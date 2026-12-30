// Keep player failures distinct from a confirmed offline connection.
export type MediaFailure = "video" | "audio";

export interface MediaFailureNotice {
  message: string;
  youtubeUrl: string | null;
}

export function mediaFailureNotice(kind: MediaFailure, online: boolean, videoId?: string): MediaFailureNotice {
  const youtubeUrl = kind === "video" && /^[A-Za-z0-9_-]{11}$/.test(videoId ?? "")
    ? `https://www.youtube.com/watch?v=${videoId}`
    : null;
  const message = !online
    ? "İnternet bağlantısı yok. Döküm, konular, testler ve vurgular çalışır."
    : kind === "video"
      ? "Video şu anda oynatılamadı. YouTube'da oturum açmanız gerekebilir. Döküm ve konularla çalışmaya devam edebilirsiniz."
      : "Ses şu anda oynatılamadı. Döküm ve konularla çalışmaya devam edebilirsiniz.";
  return { message, youtubeUrl: online ? youtubeUrl : null };
}
