export type Role = "user" | "assistant";

export type ChatMessage = {
    role: Role;
    content: string;
};

export type Provider = "gemini" | string;

export type GenerateChatOptions = {
    provider?: Provider;
    model: string;
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
};

/**
 * Mock AI chat generator for development/demo purposes.
 * Replace with actual AI SDK integration when API keys are available.
 */
export async function generateChat({ provider = "gemini", model, messages }: GenerateChatOptions): Promise<string> {
    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 500 + Math.random() * 500));

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const userMessage = lastUser?.content?.trim() || "";

    // Educational assistant mock responses
    const mockResponses = [
        "Merhaba! Ben Açık Öğretim Çalışma Asistanı'yım. Size ders içerikleri, sınav hazırlığı ve çalışma teknikleri konusunda yardımcı olabilirim.",
        "Bu harika bir soru! Açık öğretim sisteminde başarılı olmak için düzenli çalışma planı oluşturmanızı öneririm.",
        "Ders notlarını tekrar ederken aktif öğrenme tekniklerini kullanmanızı öneririm. Özellikle test çözmek ve özet çıkarmak oldukça etkilidir.",
        "Sınavlara hazırlanırken önce geçmiş yıl sorularını çözmenizi tavsiye ederim. Portal'ımızda birçok örnek soru bulabilirsiniz.",
        "Çalışma programınızı oluştururken Pomodoro tekniğini deneyebilirsiniz: 25 dakika çalışma, 5 dakika mola.",
    ];

    if (!userMessage) {
        return "Nasıl yardımcı olabilirim? Ders içerikleri, sınav hazırlığı veya çalışma teknikleri hakkında sorularınızı sorabilirsiniz.";
    }

    // Simple keyword-based mock responses
    const lowerMessage = userMessage.toLowerCase();

    if (lowerMessage.includes("sınav") || lowerMessage.includes("test")) {
        return "Sınav hazırlığı için şu adımları öneriyorum:\n\n1. **Geçmiş sınav sorularını çözün** - Soru kalıplarını öğrenirsiniz\n2. **Özet notlar çıkarın** - Önemli kavramları pekiştirirsiniz\n3. **Zamanlı pratik yapın** - Sınav stresine alışırsınız\n\nPortal'ımızdaki interaktif testlerle pratik yapabilirsiniz!";
    }

    if (lowerMessage.includes("ders") || lowerMessage.includes("konu")) {
        return "Ders çalışırken dikkat etmeniz gerekenler:\n\n- 📚 Önce ders kitabını okuyun ve ana fikirleri belirleyin\n- ✍️ Kendi notlarınızı çıkarın\n- 🧪 Her konudan sonra test çözün\n- 🔄 Düzenli tekrar yapın\n\nHangi ders hakkında yardım istersiniz?";
    }

    if (lowerMessage.includes("merhaba") || lowerMessage.includes("selam")) {
        return "Merhaba! 👋 Ben Açık Öğretim Çalışma Asistanı'yım. Size nasıl yardımcı olabilirim?\n\n- Ders içerikleri\n- Sınav hazırlığı\n- Çalışma teknikleri\n- Genel sorular";
    }

    // Default random response
    const randomIndex = Math.floor(Math.random() * mockResponses.length);
    return mockResponses[randomIndex];
}

/**
 * Check if API key is available for the given provider
 */
export function hasProviderKey(provider: Provider): boolean {
    // In static build, we don't have access to env vars
    // This would be used in a server-side context
    return false;
}
