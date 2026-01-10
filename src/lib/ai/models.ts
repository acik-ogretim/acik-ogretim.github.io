export type ModelOption = {
    label: string;
    id: string;
    provider: "openai" | "google" | "groq" | "moonshot" | "qwen" | "meta";
};

export const MODEL_OPTIONS: ModelOption[] = [
    { label: "Gemini Flash Lite", id: "gemini-flash-lite-latest", provider: "google" },
    { label: "Gemini Flash", id: "gemini-flash-latest", provider: "google" },
    { label: "Gemini Pro", id: "gemini-pro-latest", provider: "google" },
];

export function getDefaultModelId(): string {
    return "gemini-flash-latest";
}

export function normalizeOpenAIModelId(modelId: string): string {
    const trimmed = modelId.trim();
    if (trimmed.startsWith("openai/")) {
        return trimmed.slice("openai/".length);
    }
    return trimmed;
}

export function normalizeGroqModelId(modelId: string): string {
    const trimmed = modelId.trim();
    if (trimmed.startsWith("groq/")) {
        return trimmed.slice("groq/".length);
    }
    return trimmed;
}
