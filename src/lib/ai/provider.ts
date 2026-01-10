import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { openai } from "@ai-sdk/openai";
import { type LanguageModel } from "ai";
import { getApiKey } from "../gemini-client";
import {
    normalizeGroqModelId,
    normalizeOpenAIModelId,
} from "./models";

/**
 * Get a language model instance based on model ID prefix.
 *
 * Routes to:
 * - "google/..." -> Google (Gemini)
 * - "openai/..." -> OpenAI
 * - "groq/..."   -> Groq
 *
 * Adapts to client-side localStorage for API keys.
 */
const isClient = typeof window !== 'undefined';

/**
 * Get the current Google provider instance with the latest API key.
 */
export function getGoogleProvider() {
    const key = isClient ? getApiKey() || '' : '';
    return createGoogleGenerativeAI({
        apiKey: key,
    });
}

/**
 * Stable export that always routes to the latest configured provider.
 * We use a proxy that is callable (for model instantiation) and also
 * delegates property access (for tools and other SDK features).
 */
export const google = new Proxy(() => { }, {
    get(_, prop) {
        const provider = getGoogleProvider() as any;
        const value = provider[prop];
        return typeof value === 'function' ? value.bind(provider) : value;
    },
    apply(_, __, argArray) {
        return (getGoogleProvider() as any)(...argArray);
    }
}) as unknown as ReturnType<typeof createGoogleGenerativeAI>;

export function getModel(modelId: string): LanguageModel {
    const trimmed = modelId.trim();

    // ──────────────────────────────────────────────────────────────────────
    // GOOGLE (GEMINI)
    // ──────────────────────────────────────────────────────────────────────
    if (trimmed.startsWith("google/")) {
        const id = trimmed.slice("google/".length);
        return google(id);
    }

    // ──────────────────────────────────────────────────────────────────────
    // OPENAI
    // ──────────────────────────────────────────────────────────────────────
    if (trimmed.startsWith("openai/")) {
        const id = normalizeOpenAIModelId(trimmed);
        return openai(id);
    }

    // ──────────────────────────────────────────────────────────────────────
    // GROQ
    // ──────────────────────────────────────────────────────────────────────
    if (trimmed.startsWith("groq/")) {
        const id = normalizeGroqModelId(trimmed);
        return groq(id);
    }

    // Default to Google if no prefix matches
    return google(trimmed);
}
