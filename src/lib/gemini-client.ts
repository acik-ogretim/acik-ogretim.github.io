import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, streamText } from "ai";

export const SYSTEM_INSTRUCTION = `Sen bir eğitim asistanısın. Anadolu Üniversitesi ve İstanbul Üniversitesi Açıköğretim Fakültesi öğrencilerine derslerinde yardımcı oluyorsun.
Aşağıdaki kurallara kesinlikle uy:
1. Sadece ders içerikleri ve akademik konular hakkında soruları cevapla.
2. Sınav tarihleri veya okul yönetmelikleri gibi sürekli değişen bilgiler hakkında kesin konuşma, resmi kaynaklara yönlendir.
3. Cevapların kısa, net ve anlaşılır olsun.
4. Öğrencileri motive edici bir dil kullan.
5. Konu dışı (futbol, siyaset, magazin vb.) sorulara nazikçe cevap veremeyeceğini belirt.`;

export const AVAILABLE_MODELS = [
    { id: "gemini-flash-lite-latest", name: "Gemini Flash Lite", label: "Lite" },
    { id: "gemini-flash-latest", name: "Gemini Flash", label: "Flash" },
    { id: "gemini-pro-latest", name: "Gemini Pro", label: "Pro" },
] as const;

export type GeminiModelId = typeof AVAILABLE_MODELS[number]["id"];

const API_KEY_STORAGE_KEY = "gemini_api_key";

export function getApiKey(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(API_KEY_STORAGE_KEY);
}

export function saveApiKey(key: string) {
    localStorage.setItem(API_KEY_STORAGE_KEY, key);
}

export function removeApiKey() {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
}

export function hasApiKey(): boolean {
    return !!getApiKey();
}

/**
 * Generate chat response using Vercel AI SDK and Google Generative AI
 */
export async function generateGeminiResponse(
    messages: { role: "user" | "assistant"; content: string }[],
    modelId: string = "gemini-flash-latest"
): Promise<string> {
    const apiKey = getApiKey();

    if (!apiKey) {
        throw new Error("API anahtarı bulunamadı. Lütfen ayarlardan API anahtarınızı girin.");
    }

    const google = createGoogleGenerativeAI({
        apiKey: apiKey,
    });

    // Ensure modelId is valid, otherwise fallback
    const apiModelId = modelId || "gemini-flash-latest";

    try {
        const { text } = await generateText({
            model: google(apiModelId),
            system: SYSTEM_INSTRUCTION,
            messages: messages.map(m => ({
                role: m.role,
                content: m.content
            })),
        });

        return text;
    } catch (error) {
        console.error("Gemini API Error:", error);
        throw new Error(
            error instanceof Error ? error.message : "Yapay zeka yanıtı oluşturulurken bir hata meydana geldi."
        );
    }
}

/**
 * Generate streaming chat response using Vercel AI SDK
 */
export async function streamGeminiResponse(
    messages: { role: "user" | "assistant"; content: string }[],
    modelId: string = "gemini-flash-latest"
) {
    const apiKey = getApiKey();

    if (!apiKey) {
        throw new Error("API anahtarı bulunamadı. Lütfen ayarlardan API anahtarınızı girin.");
    }

    const google = createGoogleGenerativeAI({
        apiKey: apiKey,
    });

    const apiModelId = modelId || "gemini-flash-latest";

    // Filter out messages with empty content and ensure valid roles
    const validMessages = messages
        .filter(m => m.content && m.content.trim().length > 0)
        .map(m => ({
            role: m.role,
            content: m.content
        }));

    if (validMessages.length === 0) {
        throw new Error("Gönderilecek geçerli bir mesaj bulunamadı.");
    }

    try {
        console.log(`Gemini Call [${apiModelId}]:`, validMessages);
        const { textStream } = await streamText({
            model: google(apiModelId),
            system: SYSTEM_INSTRUCTION,
            messages: validMessages,
        });

        return textStream;
    } catch (error) {
        console.error("Gemini API Stream Error:", error);
        throw new Error(
            error instanceof Error ? error.message : "Akış başlatılırken bir hata oluştu."
        );
    }
}
