import type { ProviderId } from "./providers";

export interface ChatModelOption {
  id: string;
  label: string;
  free: boolean | null;
  priceNote: string;
  priceUrl: string;
  checkedAt: string;
}

const CHECKED = "2026-12-27";
export const PROVIDER_PRICE_URL: Record<ProviderId, string> = {
  gemini: "https://ai.google.dev/gemini-api/docs/pricing",
  openai: "https://developers.openai.com/api/docs/pricing",
  anthropic: "https://platform.claude.com/docs/en/about-claude/pricing",
  openrouter: "https://openrouter.ai/models",
};

const entry = (provider: ProviderId, id: string, label: string, free: boolean, priceNote: string, priceUrl = PROVIDER_PRICE_URL[provider]): ChatModelOption =>
  ({ id, label, free, priceNote, priceUrl, checkedAt: CHECKED });

// Only reviewed model IDs present in the installed text adapters.
// USD per 1M input/output tokens; free tier is subject to the provider's quotas.
const CURATED: Record<ProviderId, readonly ChatModelOption[]> = {
  gemini: [
    entry("gemini", "gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite", true, "Ücretsiz katman var. Ücretli katman: $0.30 giriş / $2.50 çıkış.", PROVIDER_PRICE_URL.gemini + "#gemini-3.5-flash-lite"),
    entry("gemini", "gemini-3.8-flash", "Gemini 3.8 Flash", true, "Ücretsiz katman var. 31 Aralık 2026'ya kadar ücretli $0.75 / $3.75; 1 Ocak 2027'den itibaren $1.50 / $7.50.", PROVIDER_PRICE_URL.gemini + "#gemini-3.8-flash"),
    entry("gemini", "gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite", true, "Ücretsiz katman var. Ücretli metin: $0.25 giriş / $1.50 çıkış.", PROVIDER_PRICE_URL.gemini + "#gemini-3.1-flash-lite"),
  ],
  openai: [
    entry("openai", "gpt-6-luna", "GPT-6 Luna", false, "Standart kısa bağlam: $0.10 giriş / $0.50 çıkış; uzun $0.20 / $0.75."),
    entry("openai", "gpt-6.1-terra", "GPT-6.1 Terra", false, "Standart kısa bağlam: $1 giriş / $5 çıkış; uzun $2 / $7.50."),
  ],
  anthropic: [
    entry("anthropic", "claude-haiku-5-5", "Claude Haiku 5.5", false, "100 bin giriş belirtecine kadar $0.10 / $0.50; üstünde $0.50 / $2.50."),
    entry("anthropic", "claude-sonnet-5-5", "Claude Sonnet 5.5", false, "Standart $2 giriş / $10 çıkış."),
  ],
  openrouter: [
    entry("openrouter", "google/gemma-4-31b-it:free", "Gemma 4 31B", true, "Ücretsiz sürüm; sağlayıcı erişimi ve kota değişebilir.", "https://openrouter.ai/google/gemma-4-31b-it:free"),
    entry("openrouter", "google/gemma-4-26b-a4b-it:free", "Gemma 4 26B A4B", true, "Ücretsiz sürüm; sağlayıcı erişimi ve kota değişebilir.", "https://openrouter.ai/google/gemma-4-26b-a4b-it:free"),
  ],
};

export function curatedModels(provider: ProviderId): readonly ChatModelOption[] {
  return [...CURATED[provider]].sort((a, b) => Number(b.free === true) - Number(a.free === true));
}

export const defaultChatModel = (provider: ProviderId): string => curatedModels(provider)[0]!.id;

export function modelDetails(provider: ProviderId, id: string): ChatModelOption {
  return CURATED[provider].find((model) => model.id === id) ??
    { id, label: id, free: null, priceNote: "", priceUrl: PROVIDER_PRICE_URL[provider], checkedAt: "" };
}

export function validModelId(id: string): boolean {
  return id.length > 0 && id.length <= 150 && !id.includes("://") && /^[a-z0-9~][a-z0-9._:/~-]*$/i.test(id);
}

// Naming is a conservative second filter even when an API lists a generation method.
// Audio/image as supported INPUT is fine, dedicated output and specialist APIs are not.
export function knownNonChat(id: string): boolean {
  return /(?:^|[-_/.:])(?:lyria|nano-banana|imagen|veo|sora|transcribe|transcription|whisper|tts|stt|speech|audio|live|realtime|robotics|embedding|embed|rerank|moderation|image|video|music|computer-use|deep-research|search-preview|batch)(?:$|[-_/.:])/i.test(id);
}
export function chatModelId(provider: ProviderId, id: string): boolean {
  if (!validModelId(id) || knownNonChat(id)) return false;
  switch (provider) {
    case "gemini": return /^gemini-(?:\d+(?:\.\d+)?-[a-z0-9-]+|helium)$/i.test(id);
    case "openai": return /^(?:gpt-\d|o\d|chatgpt-)/i.test(id);
    case "anthropic": return /^claude-/i.test(id);
    case "openrouter": return /^[a-z0-9~._-]+\/[a-z0-9._:-]+$/i.test(id);
  }
}

export function otherChatModels(provider: ProviderId, ids: readonly unknown[]): string[] {
  const selected = new Set(CURATED[provider].map((model) => model.id));
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && chatModelId(provider, id) && !selected.has(id)))].sort();
}

export function openRouterTextModel(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const { id, architecture } = value as { id?: unknown; architecture?: { input_modalities?: unknown; output_modalities?: unknown } };
  return typeof id === "string" && chatModelId("openrouter", id) &&
    Array.isArray(architecture?.input_modalities) && architecture.input_modalities.includes("text") &&
    Array.isArray(architecture?.output_modalities) && architecture.output_modalities.length === 1 && architecture.output_modalities[0] === "text";
}
