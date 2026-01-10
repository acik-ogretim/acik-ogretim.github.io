import { tool } from "ai";
import { z } from "zod";

export const getWeather = tool({
    description: "Bir şehir için hava durumunu al (şimdilik simüle edilmiş).",
    inputSchema: z.object({
        city: z.string().min(1).describe("Şehir adı, örn. İstanbul"),
        country: z
            .string()
            .optional()
            .describe("İsteğe bağlı ülke, örn. Türkiye veya TR"),
    }),
    execute: async ({ city, country }) => {
        const seed = `${city.toLowerCase()}-${country?.toLowerCase() ?? ""}`;
        const hash = Array.from(seed).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

        const conditions = ["güneşli", "bulutlu", "yağmurlu", "rüzgarlı", "sisli"] as const;
        const condition = conditions[hash % conditions.length];
        const tempC = (hash % 28) - 2; // -2..25

        return {
            location: { city, country: country ?? null },
            condition,
            temperatureC: tempC,
            source: "mock",
            note: "Bu araç şimdilik simüle edilmiştir.",
        };
    },
});
