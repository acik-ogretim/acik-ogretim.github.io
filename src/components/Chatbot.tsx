"use client";

import {
    BugIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    SearchIcon,
    SettingsIcon,
    SparklesIcon
} from "lucide-react";
import { nanoid } from "nanoid";
import {
    useEffect,
    useMemo,
    useState
} from "react";

import {
    Context,
    ContextContent,
    ContextContentBody,
    ContextContentFooter,
    ContextContentHeader,
    ContextInputUsage,
    ContextOutputUsage,
    ContextTrigger,
} from "@/components/ai-elements/context";
import {
    Conversation,
    ConversationContent,
    ConversationEmptyState,
    ConversationScrollButton
} from "@/components/ai-elements/conversation";
import {
    PromptInput,
    PromptInputBody,
    PromptInputButton,
    PromptInputFooter,
    PromptInputHeader,
    PromptInputSelect,
    PromptInputSelectContent,
    PromptInputSelectItem,
    PromptInputSelectTrigger,
    PromptInputSelectValue,
    PromptInputSubmit,
    PromptInputTextarea,
    PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { ApiKeySettings } from "@/components/ApiKeySettings";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { MessageParts } from "@/components/chat/MessageParts";
import { Button } from "@/components/ui/button";
import { MODEL_OPTIONS } from "@/lib/ai/models";
import { getModel } from "@/lib/ai/provider";
import { tools } from "@/lib/ai/tools";
import {
    deriveVisiblePath,
    getSiblingsForMessage,
    mergeMessagesById,
    ROOT_PARENT_ID
} from "@/lib/chat/branching";
import { cn } from "@/lib/cn";
import {
    hasApiKey,
} from "@/lib/gemini-client";
import { streamText } from "ai";

const STORAGE_KEY_SESSIONS = "chat_sessions_v4";
const STORAGE_KEY_ACTIVE_SESSION = "active_session_id_v4";

// Explicit type for our storage to avoid AI SDK version mismatches
export type StoredMessage = {
    id: string;
    role: "user" | "assistant" | "system";
    content: string;
    parts: any[];
    timestamp: number;
    model?: string;
    metadata?: any;
};

type ChatSession = {
    id: string;
    title: string;
    createdAt: number;
    messages: StoredMessage[];
    branchSelection: Record<string, number | undefined>;
};

export default function Chatbot() {
    // --- State ---
    const [sessions, setSessions] = useState<ChatSession[]>([]);
    const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
    const [messages, setMessages] = useState<StoredMessage[]>([]);
    const [branchSelection, setBranchSelection] = useState<Record<string, number | undefined>>({});
    const [input, setInput] = useState("");
    const [isGenerating, setIsGenerating] = useState(false);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [hasKey, setHasKey] = useState(false);
    const [selectedModel, setSelectedModel] = useState<string>(() => {
        if (typeof window !== "undefined") {
            return localStorage.getItem("chatbot_selected_model_v4") || "gemini-flash-latest";
        }
        return "gemini-flash-latest";
    });
    const [useSearch, setUseSearch] = useState<boolean>(() => {
        if (typeof window !== "undefined") {
            const saved = localStorage.getItem("chatbot_use_search_v4");
            return saved !== null ? JSON.parse(saved) : false;
        }
        return false;
    });
    const [debug, setDebug] = useState<boolean>(() => {
        if (typeof window !== "undefined") {
            const saved = localStorage.getItem("chatbot_debug_v4");
            return saved !== null ? JSON.parse(saved) : false;
        }
        return false;
    });

    // Initial Load
    useEffect(() => {
        setHasKey(hasApiKey());
        const savedSessions = localStorage.getItem(STORAGE_KEY_SESSIONS);
        let parsedSessions: ChatSession[] = [];
        if (savedSessions) {
            try { parsedSessions = JSON.parse(savedSessions); } catch (e) { console.error(e); }
        }

        if (parsedSessions.length === 0) {
            const newSession = createNewSession();
            parsedSessions = [newSession];
        }

        setSessions(parsedSessions);
        const savedActiveId = localStorage.getItem(STORAGE_KEY_ACTIVE_SESSION);
        const initialActiveId = savedActiveId && parsedSessions.find(s => s.id === savedActiveId)
            ? savedActiveId
            : parsedSessions[0].id;
        setActiveSessionId(initialActiveId);
    }, []);

    // Sync state with active session
    useEffect(() => {
        if (!activeSessionId) return;
        const current = sessions.find(s => s.id === activeSessionId);
        if (current) {
            setMessages(current.messages);
            setBranchSelection(current.branchSelection || {});
            localStorage.setItem(STORAGE_KEY_ACTIVE_SESSION, activeSessionId);
        }
    }, [activeSessionId, sessions]);

    // Save settings
    useEffect(() => {
        if (typeof window === "undefined") return;
        localStorage.setItem("chatbot_selected_model_v4", selectedModel);
        localStorage.setItem("chatbot_use_search_v4", JSON.stringify(useSearch));
        localStorage.setItem("chatbot_debug_v4", JSON.stringify(debug));
    }, [selectedModel, useSearch, debug]);

    // Update key status only on mount
    useEffect(() => {
        setHasKey(hasApiKey());
    }, []);

    // Derived visible messages
    const visibleMessages = useMemo(() =>
        deriveVisiblePath(messages as any, branchSelection) as unknown as StoredMessage[],
        [messages, branchSelection]);

    // Create New Session
    const createNewSession = (): ChatSession => ({
        id: nanoid(),
        title: "Yeni Sohbet",
        createdAt: Date.now(),
        messages: [],
        branchSelection: {}
    });

    const handleNewChat = () => {
        const newSess = createNewSession();
        setSessions(prev => [newSess, ...prev]);
        setActiveSessionId(newSess.id);
        if (window.innerWidth < 768) setIsSidebarOpen(false);
    };

    const handleDeleteChat = (id: string) => {
        setSessions(prev => {
            const filtered = prev.filter(s => s.id !== id);
            if (filtered.length === 0) return [createNewSession()];
            return filtered;
        });
        if (activeSessionId === id) {
            const remaining = sessions.filter(s => s.id !== id);
            setActiveSessionId(remaining.length > 0 ? remaining[0].id : null);
        }
    };

    const handleSelectChat = (id: string) => {
        setActiveSessionId(id);
        if (window.innerWidth < 768) setIsSidebarOpen(false);
    };

    // Branch Switcher
    const handleSwitchBranch = (messageId: string, direction: number) => {
        const msg = messages.find(m => m.id === messageId);
        if (!msg) return;
        const { parentKey, siblings, index } = getSiblingsForMessage(messages as any, msg as any);
        const nextIdx = (index + direction + siblings.length) % siblings.length;

        const newSelection = { ...branchSelection, [parentKey]: nextIdx };
        setBranchSelection(newSelection);

        // Save to current session
        setSessions(prev => prev.map(s =>
            s.id === activeSessionId ? { ...s, branchSelection: newSelection } : s
        ));
    };

    // Chat Execution
    const handleSubmit = async (e?: { preventDefault: () => void }, customText?: string) => {
        e?.preventDefault?.();
        const text = customText || input;
        if (!text.trim() || isGenerating) return;

        if (!hasApiKey()) {
            setIsSettingsOpen(true);
            return;
        }

        const userMsgId = nanoid();
        const lastMsg = visibleMessages[visibleMessages.length - 1];
        const parentId = lastMsg?.id || ROOT_PARENT_ID;

        const userMsg: StoredMessage = {
            id: userMsgId,
            role: "user",
            content: text,
            parts: [{ type: "text", text }],
            timestamp: Date.now(),
            metadata: { parentId }
        };

        const updatedMessages = mergeMessagesById(messages as any, [userMsg] as any[]) as unknown as StoredMessage[];
        setMessages(updatedMessages);
        setInput("");
        setIsGenerating(true);

        // Update session immediately for user msg
        updateSession(activeSessionId!, updatedMessages);

        try {
            const assistantMsgId = nanoid();
            const assistantMsg: StoredMessage = {
                id: assistantMsgId,
                role: "assistant",
                content: "",
                parts: [],
                timestamp: Date.now(),
                model: selectedModel,
                metadata: { parentId: userMsgId }
            };

            setMessages(prev => mergeMessagesById(prev as any, [assistantMsg] as any[]) as unknown as StoredMessage[]);

            // Detect if model is google or default
            const isGoogleModel = selectedModel.includes("google") || !selectedModel.includes("/");
            // Check if model supports thinking
            const supportsThinking = selectedModel.includes("pro") || selectedModel.includes("thinking");

            // Build tools
            const activeTools: any = { ...tools };

            const result = await streamText({
                model: getModel(selectedModel),
                system: `Sen yardımsever ve yetenekli bir yapay zeka asistanısın.
                Eğitim portalı asistanı olarak kullanıcılara her konuda yardımcı olabilirsin.
                Gerektiğinde güncel bilgilere erişmek için Google Search özelliğini kullanabilirsin.
                Lütfen araçları ve düşünme (thinking) yeteneğini gerektiğinde kullan.`,
                messages: visibleMessages.concat(userMsg)
                    .map(m => {
                        const mapped: any = {
                            role: m.role as "user" | "assistant",
                            content: m.content || ""
                        };

                        // Map our stored tool parts back to AI SDK toolInvocations
                        // Support both our new 'tool-call/result' and legacy 'tool-invocation' types
                        const toolInvocations = m.parts
                            ?.filter(p => p.type === "tool-call" || p.type === "tool-result" || p.type === "tool-invocation")
                            ?.map(p => {
                                if (p.type === "tool-call" || p.type === "tool-invocation") {
                                    return {
                                        state: "call",
                                        toolCallId: p.toolCallId,
                                        toolName: p.toolName,
                                        args: ("input" in p) ? (p as any).input : (p as any).args
                                    };
                                }
                                return {
                                    state: "result",
                                    toolCallId: p.toolCallId,
                                    toolName: p.toolName,
                                    args: ("input" in p) ? (p as any).input : (p as any).args,
                                    result: ("output" in p) ? (p as any).output : (p as any).result
                                };
                            });

                        if (toolInvocations && toolInvocations.length > 0) {
                            mapped.toolInvocations = toolInvocations;
                        }

                        return mapped;
                    })
                    .filter(m => m.content.trim().length > 0 || (m.toolInvocations && m.toolInvocations.length > 0)),
                tools: activeTools,
                maxSteps: 5,
                providerOptions: isGoogleModel ? {
                    google: {
                        ...(supportsThinking ? {
                            thinkingConfig: {
                                thinkingBudget: 8192,
                                includeThoughts: true,
                            },
                        } : {}),
                        ...(useSearch ? {
                            googleSearch: {}, // Native grounding enabled here
                        } : {}),
                    },
                } : {},
            } as any);

            let currentParts: any[] = [];
            let currentText = "";

            for await (const chunk of result.fullStream) {
                if (debug) console.log("Stream Chunk:", chunk.type, chunk);

                // IMPORTANT: Create a new array reference for parts to trigger React re-renders effectively
                const nextParts = [...currentParts];

                if (chunk.type === "text-delta") {
                    const delta = (chunk as any).textDelta || (chunk as any).text || "";
                    currentText += delta;

                    const lastPartIdx = nextParts.length - 1;
                    if (lastPartIdx >= 0 && nextParts[lastPartIdx].type === "text") {
                        nextParts[lastPartIdx] = { ...nextParts[lastPartIdx], text: nextParts[lastPartIdx].text + delta };
                    } else {
                        nextParts.push({ type: "text", text: delta });
                    }
                } else if (chunk.type === "reasoning-delta") {
                    const delta = (chunk as any).reasoningDelta || (chunk as any).textDelta || "";
                    const lastPartIdx = nextParts.length - 1;
                    if (lastPartIdx >= 0 && nextParts[lastPartIdx].type === "reasoning") {
                        nextParts[lastPartIdx] = { ...nextParts[lastPartIdx], text: nextParts[lastPartIdx].text + delta };
                    } else {
                        nextParts.push({ type: "reasoning", text: delta, state: "streaming" });
                    }
                } else if (chunk.type === "tool-call") {
                    const toolChunk = chunk as any;
                    nextParts.push({
                        type: "tool-call",
                        toolCallId: toolChunk.toolCallId,
                        toolName: toolChunk.toolName,
                        args: toolChunk.args || {},
                        input: toolChunk.args || {}, // For UI compatibility
                        state: "input-available"
                    });
                } else if (chunk.type === "tool-result") {
                    const toolChunk = chunk as any;
                    const partIndex = nextParts.findIndex(p => (p.type === "tool-call" || p.type === "tool-result") && p.toolCallId === toolChunk.toolCallId);
                    if (partIndex !== -1) {
                        nextParts[partIndex] = {
                            ...nextParts[partIndex],
                            type: "tool-result",
                            result: toolChunk.result,
                            output: toolChunk.result,
                            state: "output-available"
                        };
                    } else {
                        nextParts.push({
                            type: "tool-result",
                            toolCallId: toolChunk.toolCallId,
                            toolName: toolChunk.toolName,
                            args: toolChunk.args,
                            input: toolChunk.args,
                            result: toolChunk.result,
                            output: toolChunk.result,
                            state: "output-available"
                        });
                    }
                } else if (chunk.type === "source") {
                    const sourceChunk = chunk as any;
                    nextParts.push({
                        type: "source-url",
                        url: sourceChunk.source.url,
                        title: sourceChunk.source.title
                    });
                } else if (chunk.type === "error") {
                    console.error("Stream Chunk Error:", chunk);
                    currentText += `\n\n⚠️ Üzgünüm, bir hata oluştu: ${(chunk as any).error?.message || "Bilinmeyen hata"}`;
                }

                currentParts = nextParts;

                // Update UI state with NEW object references
                setMessages(prev => prev.map(m =>
                    m.id === assistantMsgId ? { ...m, content: currentText, parts: [...nextParts] } : m
                ));
            }

            // Final sync
            const finalParts = currentParts.map(p =>
                p.type === "reasoning" ? { ...p, state: "complete" } : p
            );

            const assistantTotalMsg: StoredMessage = {
                ...assistantMsg,
                content: currentText,
                parts: finalParts
            };

            setMessages(prev => {
                const merged = mergeMessagesById(prev as any, [assistantTotalMsg] as any[]) as unknown as StoredMessage[];
                updateSession(activeSessionId!, merged);
                return merged;
            });

        } catch (error) {
            console.error("AI Stream Error:", error);
        } finally {
            setIsGenerating(false);
        }
    };

    const updateSession = (sid: string, newMessages: StoredMessage[]) => {
        setSessions(prev => {
            const updated = prev.map(s => s.id === sid ? { ...s, messages: newMessages } : s);
            localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(updated));
            return updated;
        });
    };

    return (
        <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-color)]" data-theme-section="chatbot">
            {/* Sidebar */}
            <ChatSidebar
                activeChatId={activeSessionId}
                sessions={sessions}
                onSelectChat={handleSelectChat}
                onNewChat={handleNewChat}
                onDeleteChat={handleDeleteChat}
                onSettings={() => setIsSettingsOpen(true)}
                className={cn(
                    "fixed inset-y-0 left-0 z-50 transform border-r bg-[var(--bg-color)] transition-transform duration-300 md:relative md:translate-x-0",
                    isSidebarOpen ? "translate-x-0" : "-translate-x-full"
                )}
            />

            {/* Mobile Overlay */}
            {isSidebarOpen && (
                <div
                    className="fixed inset-0 z-40 bg-black/50 md:hidden"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Main Chat Area */}
            <div className="flex flex-1 flex-col relative overflow-hidden h-full">
                <ChatHeader
                    onNewChat={handleNewChat}
                    onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
                    actions={
                        <div className="flex items-center gap-1">
                            <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => setIsSettingsOpen(true)}
                                className="text-[var(--text-color-muted)] hover:text-[var(--primary-color)] transition-colors"
                            >
                                <SettingsIcon className="size-4" />
                            </Button>
                        </div>
                    }
                />

                <Conversation className="flex-1 bg-gradient-to-b from-[var(--bg-color)] to-[var(--bg-color-alt,var(--bg-color))]">
                    <ConversationContent>
                        {visibleMessages.length === 0 ? (
                            <ConversationEmptyState
                                title="Merhaba! Ben senin çalışma asistanınım."
                                description="Derslerin, sınavların veya merak ettiğin akademik konularda bana her şeyi sorabilirsin."
                                icon={
                                    <div className="relative">
                                        <div className="absolute inset-0 blur-xl opacity-20 bg-[var(--primary-color)] animate-pulse" />
                                        <SparklesIcon className="size-10 text-[var(--primary-color)] relative z-10" />
                                    </div>
                                }
                            />
                        ) : (
                            <div className="flex flex-col gap-6 max-w-3xl mx-auto w-full">
                                {visibleMessages.map((m, idx) => {
                                    const { siblings, index } = getSiblingsForMessage(messages as any, m as any);
                                    const hasBranches = siblings.length > 1;

                                    return (
                                        <div key={m.id} className="group/msg relative">
                                            {/* Branch Switcher Floating UI */}
                                            {hasBranches && (
                                                <div className="absolute -left-12 top-0 flex items-center bg-[var(--bg-color)] border border-[var(--border-color)] rounded-full px-1.5 py-1 text-[10px] opacity-0 group-hover/msg:opacity-100 transition-opacity z-10 shadow-sm">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-xs"
                                                        className="h-5 w-5"
                                                        onClick={() => handleSwitchBranch(m.id, -1)}
                                                    >
                                                        <ChevronLeftIcon className="size-3" />
                                                    </Button>
                                                    <span className="mx-1 font-medium">{index + 1}/{siblings.length}</span>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-xs"
                                                        className="h-5 w-5"
                                                        onClick={() => handleSwitchBranch(m.id, 1)}
                                                    >
                                                        <ChevronRightIcon className="size-3" />
                                                    </Button>
                                                </div>
                                            )}

                                            <MessageParts
                                                message={m as any}
                                                status={isGenerating && idx === visibleMessages.length - 1 ? "streaming" : "ready"}
                                                isLastMessage={idx === visibleMessages.length - 1}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </ConversationContent>
                    <ConversationScrollButton />
                </Conversation>

                {/* Prompt Input Bubble */}
                <div className="z-10 w-full bg-gradient-to-t from-[var(--bg-color)] via-[var(--bg-color)]/90 to-transparent px-4 pb-6 pt-2">
                    <div className="mx-auto w-full max-w-3xl">
                        <PromptInput onSubmit={() => handleSubmit()} className="w-full rounded-3xl border border-[var(--border-color)] bg-[var(--card-bg)]/80 backdrop-blur-md shadow-2xl shadow-black/10 transition-all duration-500 hover:shadow-primary/5 focus-within:border-[var(--primary-color)]/50">
                            <PromptInputHeader className="peer empty:hidden px-0 pb-0" />

                            <PromptInputBody className="peer-empty:[&>textarea]:pt-5 peer-empty:[&>textarea]:pb-0 peer-empty:[&>textarea]:min-h-[52px]">
                                <PromptInputTextarea
                                    value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    placeholder="Bir mesaj yazın..."
                                    className="min-h-[48px] pl-5 py-3 text-base border-none focus-visible:ring-0 bg-transparent"
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSubmit();
                                        }
                                    }}
                                />
                            </PromptInputBody>

                            <PromptInputFooter className="pr-3 pb-2">
                                <PromptInputTools className="min-w-0 flex-1 overflow-hidden">
                                    <PromptInputSelect value={selectedModel} onValueChange={(val) => {
                                        setSelectedModel(val);
                                    }}>
                                        <PromptInputSelectTrigger className="h-8 border-none bg-transparent hover:bg-[var(--button-bg-hover)]">
                                            <PromptInputSelectValue />
                                        </PromptInputSelectTrigger>
                                        <PromptInputSelectContent>
                                            {MODEL_OPTIONS.map(m => (
                                                <PromptInputSelectItem key={m.id} value={m.id}>
                                                    <div className="flex items-center gap-2">
                                                        <div className={cn("size-2 rounded-full",
                                                            m.id.includes("pro") ? "bg-purple-500" : m.id.includes("flash") ? "bg-blue-500" : "bg-green-500"
                                                        )} />
                                                        <span>{m.label}</span>
                                                    </div>
                                                </PromptInputSelectItem>
                                            ))}
                                        </PromptInputSelectContent>
                                    </PromptInputSelect>

                                    <div className="mx-1 h-4 w-px bg-[var(--border-color)]/50" />

                                    <PromptInputButton
                                        aria-pressed={useSearch}
                                        onClick={() => setUseSearch((v) => !v)}
                                        type="button"
                                        variant={useSearch ? "secondary" : "ghost"}
                                        className={cn(
                                            "h-8 transition-all px-2 md:px-3",
                                            useSearch && "bg-[var(--primary-color)]/10 text-[var(--primary-color)] hover:bg-[var(--primary-color)]/20"
                                        )}
                                    >
                                        <SearchIcon className="size-4" />
                                        <span className="hidden lg:inline text-xs font-medium ml-1.5">Arama</span>
                                    </PromptInputButton>

                                    <PromptInputButton
                                        aria-pressed={debug}
                                        onClick={() => setDebug((v) => !v)}
                                        type="button"
                                        variant={debug ? "secondary" : "ghost"}
                                        className={cn("h-8 px-2 md:px-3", debug && "bg-orange-500/10 text-orange-500")}
                                    >
                                        <BugIcon className="size-4" />
                                        <span className="hidden lg:inline text-xs font-medium ml-1.5">Hata Ayıkla</span>
                                    </PromptInputButton>
                                </PromptInputTools>

                                <div className="flex shrink-0 items-center gap-2">
                                    <Context
                                        maxOutputTokens={128000}
                                        usedTokens={0}
                                        modelId={selectedModel}
                                    >
                                        <ContextTrigger className="h-8" />
                                        <ContextContent align="end">
                                            <ContextContentHeader />
                                            <ContextContentBody>
                                                <ContextInputUsage />
                                                <ContextOutputUsage />
                                                <ContextContentFooter />
                                            </ContextContentBody>
                                        </ContextContent>
                                    </Context>
                                    <PromptInputSubmit status={isGenerating ? "streaming" : "ready"} className="size-9 rounded-full shrink-0 shadow-lg shadow-primary/20 transition-transform hover:scale-105 active:scale-95" />
                                </div>
                            </PromptInputFooter>
                        </PromptInput>
                        <div className="mt-3 text-center text-[10px] font-medium text-[var(--text-color-muted)] opacity-60">
                            Yapay zeka hatalar yapabilir. Önemli bilgileri kontrol edin.
                        </div>
                    </div>
                </div>
            </div>

            {/* Modals */}
            <ApiKeySettings
                isOpen={isSettingsOpen}
                onClose={() => {
                    setIsSettingsOpen(false);
                    setHasKey(hasApiKey());
                }}
            />
        </div>
    );
}
