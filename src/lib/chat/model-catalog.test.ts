import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatModelId, curatedModels, defaultChatModel, knownNonChat, modelDetails, openRouterTextModel, otherChatModels, validModelId } from "./model-catalog";
import { allModels, fetchLiveModels, modelFor } from "./providers";

class Memory {
  private values = new Map<string, string>();
  getItem(k: string) { return this.values.get(k) ?? null; }
  setItem(k: string, v: string) { this.values.set(k, v); }
  removeItem(k: string) { this.values.delete(k); }
}
beforeEach(() => { vi.stubGlobal("localStorage", new Memory()); });
afterEach(() => vi.unstubAllGlobals());

describe("sohbet modeli kataloğu", () => {
  it("ücretsiz katmanı olan sağlayıcıların varsayılanları doğrulanmış ücretsiz modeldir", () => {
    expect(modelDetails("gemini", defaultChatModel("gemini")).free).toBe(true);
    expect(modelDetails("openrouter", defaultChatModel("openrouter")).free).toBe(true);
    expect(curatedModels("openai").every(m => m.free === false)).toBe(true);
    expect(curatedModels("anthropic").every(m => m.free === false)).toBe(true);
    expect(modelFor({provider: "gemini", models: {}})).toBe("gemini-3.5-flash-lite");
  });
  it("seçilmiş model fiyat kaynakları ve tarihleri dolu, bilinmeyen fiyat boş", () => {
    for (const provider of ["gemini","openai","anthropic","openrouter"] as const) {
      const models = curatedModels(provider);
      expect(new Set(models.map(m => m.id)).size).toBe(models.length);
      for (const m of models) {
        expect(m.priceUrl.startsWith("https://")).toBe(true);
        expect(m.checkedAt).toMatch(/^2026-12-\d{2}$/);
        expect(m.priceNote).not.toBe("");
        expect(chatModelId(provider,m.id)).toBe(true);
      }
    }
    expect(modelDetails("gemini","gemini-99-test")).toMatchObject({free:null,priceNote:"",checkedAt:""});
  });
  it("Gemini özel üretim modellerini ayırır, metin sohbetlerini korur", () => {
    const wrong = ["lyria-3","gemini-transcribe-1","gemini-robotics-er-1","nano-banana-2","gemini-3.5-flash-lite-image","gemini-3.8-flash-tts","gemini-4-live","gemini-embedding-2","veo-3"];
    for (const id of wrong) expect(chatModelId("gemini",id)).toBe(false);
    expect(chatModelId("gemini","gemini-3.8-flash")).toBe(true);
    expect(chatModelId("gemini","gemini-helium")).toBe(true);
  });
  it("OpenAI ses, gerçek zaman, görsel ve özel arama modelini çıkarır", () => {
    for(const id of ["gpt-5-audio","gpt-4o-realtime-preview","gpt-image-1","gpt-4o-search-preview","text-embedding-3-large","whisper-1"]) expect(chatModelId("openai",id)).toBe(false);
    expect(chatModelId("openai","gpt-6.1-terra")).toBe(true);
    expect(chatModelId("openai","o4-mini")).toBe(true);
  });
  it("Anthropic yalnız sohbet ailesini alır", () => {
    expect(chatModelId("anthropic","claude-sonnet-5-5")).toBe(true);
    expect(chatModelId("anthropic","claude-embedding-1")).toBe(false);
    expect(chatModelId("anthropic","other-service")).toBe(false);
  });
  it("OpenRouter hem metin girişi hem yalnız metin çıkışı ister", () => {
    const m = {id:"google/gemma-4-31b-it:free",architecture:{input_modalities:["text","image"],output_modalities:["text"]}};
    expect(openRouterTextModel(m)).toBe(true);
    expect(openRouterTextModel({...m,architecture:{input_modalities:["text"],output_modalities:["audio"]}})).toBe(false);
    expect(openRouterTextModel({...m,architecture:{input_modalities:["image"],output_modalities:["text"]}})).toBe(false);
    expect(openRouterTextModel({id:"other/model"})).toBe(false);
    expect(openRouterTextModel(null)).toBe(false);
  });
  it("diğerler listesi tekrarsızdır, seçilmişleri ve özel üretim modellerini göstermez", () => {
    expect(otherChatModels("gemini",["gemini-3.5-flash-lite","gemini-3.9-flash","gemini-3.9-flash","nano-banana","gemini-3.9-flash-image",null])).toEqual(["gemini-3.9-flash"]);
    expect(validModelId("newvendor/chat-1:free")).toBe(true);
    expect(validModelId("")).toBe(false);
    expect(validModelId("https://example.com/model")).toBe(false);
    expect(knownNonChat("gemini-robotics-er-1")).toBe(true);
  });
  it("eski filtresiz önbellek kullanılmaz; yeni liste yalnız metin kimliklerini korur", async () => {
    localStorage.setItem("yz-modeller-gemini",JSON.stringify(["gemini-robotics-er-1","gemini-9.1-flash"]));
    localStorage.setItem("yz-modeller-chat-v2-gemini",JSON.stringify(["gemini-9.2-flash","gemini-9.2-flash-image"]));
    const models=await allModels("gemini");
    expect(models).toContain("gemini-9.2-flash");
    expect(models).not.toContain("gemini-9.1-flash");
    expect(models).not.toContain("gemini-9.2-flash-image");
  });
  it("Gemini API generateContent özelliği tek başına yeterli değildir", async () => {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({models:[
      {name:"models/gemini-9.3-flash",supportedGenerationMethods:["generateContent"]},
      {name:"models/gemini-robotics-er-1",supportedGenerationMethods:["generateContent"]},
      {name:"models/lyria-9",supportedGenerationMethods:["generateContent"]},
      {name:"models/gemini-9.4-flash",supportedGenerationMethods:["countTokens"]},
    ]})}));
    expect(await fetchLiveModels("gemini","synthetic-test")).toEqual(["gemini-9.3-flash"]);
    expect(await allModels("gemini")).toContain("gemini-9.3-flash");
  });
});
