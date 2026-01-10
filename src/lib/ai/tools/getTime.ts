import { tool } from "ai";
import { z } from "zod";

export const getTime = tool({
    description: "Geçerli sunucu saatini ISO dizesi olarak al.",
    inputSchema: z.object({
        format: z
            .enum(["iso"])
            .optional()
            .describe("İsteğe bağlı çıktı formatı. Şimdilik sadece 'iso' destekleniyor."),
    }),
    execute: async ({ format }) => {
        return {
            now: new Date().toISOString(),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            format: format ?? "iso",
        };
    },
});
