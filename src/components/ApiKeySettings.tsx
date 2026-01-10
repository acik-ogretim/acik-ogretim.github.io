"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { getApiKey, removeApiKey, saveApiKey } from "@/lib/gemini-client";
import { AlertCircle, Check, ExternalLink, Eye, EyeOff, Key, X } from "lucide-react";
import { useEffect, useState } from "react";

interface ApiKeySettingsProps {
    isOpen: boolean;
    onClose: () => void;
    onKeyChange?: (hasKey: boolean) => void;
}

export function ApiKeySettings({ isOpen, onClose, onKeyChange }: ApiKeySettingsProps) {
    const [apiKey, setApiKey] = useState("");
    const [showKey, setShowKey] = useState(false);
    const [hasExistingKey, setHasExistingKey] = useState(false);
    const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
    const [errorMessage, setErrorMessage] = useState("");

    useEffect(() => {
        if (isOpen) {
            const existingKey = getApiKey();
            setHasExistingKey(!!existingKey);
            if (existingKey) {
                // Show masked key
                setApiKey("•".repeat(Math.min(existingKey.length, 40)));
            } else {
                setApiKey("");
            }
            setStatus("idle");
            setErrorMessage("");
        }
    }, [isOpen]);

    const handleSave = () => {
        if (!apiKey || apiKey.startsWith("•")) {
            setErrorMessage("Lütfen geçerli bir API anahtarı girin.");
            setStatus("error");
            return;
        }

        // Basic validation - Gemini API keys start with "AI"
        if (!apiKey.startsWith("AI") || apiKey.length < 30) {
            setErrorMessage("API anahtarı geçersiz görünüyor. Google AI Studio'dan aldığınız anahtarı kontrol edin.");
            setStatus("error");
            return;
        }

        setStatus("saving");
        saveApiKey(apiKey.trim());
        setHasExistingKey(true);
        setStatus("saved");
        onKeyChange?.(true);

        setTimeout(() => {
            onClose();
        }, 1000);
    };

    const handleRemove = () => {
        removeApiKey();
        setApiKey("");
        setHasExistingKey(false);
        setStatus("idle");
        onKeyChange?.(false);
    };

    const handleInputChange = (value: string) => {
        // If user is editing the masked key, clear it
        if (apiKey.startsWith("•")) {
            setApiKey(value.replace(/•/g, ""));
        } else {
            setApiKey(value);
        }
        setStatus("idle");
        setErrorMessage("");
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div
                className="relative mx-4 w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--card-bg)] p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="mb-6 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary-color)]/10">
                            <Key className="h-5 w-5 text-[var(--primary-color)]" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-[var(--text-color)]">API Ayarları</h2>
                            <p className="text-sm text-[var(--text-color-muted)]">Gemini API anahtarınızı girin</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-color-muted)] transition hover:bg-[var(--button-bg-hover)]"
                        aria-label="Kapat"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Info Box */}
                <div className="mb-4 rounded-xl bg-[var(--primary-color)]/5 p-4">
                    <p className="text-sm text-[var(--text-color)]">
                        Chatbot'u kullanmak için bir Gemini API anahtarına ihtiyacınız var.
                        API anahtarınız yalnızca tarayıcınızda saklanır ve hiçbir sunucuya gönderilmez.
                    </p>
                    <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[var(--primary-color)] hover:underline"
                    >
                        Google AI Studio'dan API anahtarı al
                        <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                </div>

                {/* Input */}
                <div className="mb-4">
                    <label className="mb-2 block text-sm font-medium text-[var(--text-color)]">
                        API Anahtarı
                    </label>
                    <div className="relative">
                        <input
                            type={showKey ? "text" : "password"}
                            value={apiKey}
                            onChange={(e) => handleInputChange(e.target.value)}
                            placeholder="AIza..."
                            className={cn(
                                "w-full rounded-xl border bg-[var(--bg-color)] px-4 py-3 pr-12 text-sm text-[var(--text-color)] placeholder:text-[var(--text-color-muted)] focus:outline-none focus:ring-2",
                                status === "error"
                                    ? "border-red-500 focus:ring-red-500/20"
                                    : "border-[var(--border-color)] focus:ring-[var(--primary-color)]/20"
                            )}
                        />
                        <button
                            type="button"
                            onClick={() => setShowKey(!showKey)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-color-muted)] hover:text-[var(--text-color)]"
                            aria-label={showKey ? "Gizle" : "Göster"}
                        >
                            {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                    </div>

                    {/* Error Message */}
                    {status === "error" && errorMessage && (
                        <div className="mt-2 flex items-center gap-2 text-sm text-red-500">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    {/* Success Message */}
                    {status === "saved" && (
                        <div className="mt-2 flex items-center gap-2 text-sm text-emerald-500">
                            <Check className="h-4 w-4 shrink-0" />
                            <span>API anahtarı kaydedildi.</span>
                        </div>
                    )}
                </div>

                {/* Buttons */}
                <div className="flex gap-3">
                    {hasExistingKey && (
                        <Button
                            variant="outline"
                            onClick={handleRemove}
                            className="flex-1"
                        >
                            Anahtarı Sil
                        </Button>
                    )}
                    <Button
                        onClick={handleSave}
                        disabled={status === "saving" || !apiKey || apiKey.startsWith("•")}
                        className="flex-1"
                    >
                        {status === "saving" ? "Kaydediliyor..." : status === "saved" ? "Kaydedildi" : "Kaydet"}
                    </Button>
                </div>

                {/* Privacy Note */}
                <p className="mt-4 text-center text-xs text-[var(--text-color-muted)]">
                    🔒 Anahtarınız güvenle tarayıcınızda saklanır
                </p>
            </div>
        </div>
    );
}

export default ApiKeySettings;
