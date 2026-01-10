"use client";

import {
    ChainOfThought,
    ChainOfThoughtContent,
    ChainOfThoughtHeader,
    ChainOfThoughtImage,
    ChainOfThoughtSearchResult,
    ChainOfThoughtSearchResults,
    ChainOfThoughtStep,
} from "@/components/ai-elements/chain-of-thought";
import {
    Message,
    MessageAction,
    MessageActions,
    MessageAttachment,
    MessageAttachments,
    MessageContent,
    MessageResponse,
} from "@/components/ai-elements/message";
import {
    Reasoning,
    ReasoningContent,
    ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import {
    Source,
    Sources,
    SourcesContent,
    SourcesTrigger,
} from "@/components/ai-elements/sources";
import {
    Tool,
    ToolContent,
    ToolHeader,
    ToolInput,
    ToolOutput,
} from "@/components/ai-elements/tool";
import { MarkdownWithCitations } from "@/components/chat/MarkdownWithCitations";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { formatMessageTimestamp, hasModel, hasTimestamp } from "@/lib/chat/message-types";
import { cn } from "@/lib/cn";
import type { ChatStatus, UIMessage } from "ai";
import {
    getToolOrDynamicToolName,
    isToolOrDynamicToolUIPart,
} from "ai";
import {
    ClockIcon,
    CloudSunIcon,
    CopyIcon,
    DownloadIcon,
    FileIcon,
    FileTextIcon,
    ImageIcon,
    Maximize2Icon,
    RefreshCcwIcon,
    SearchIcon,
    WrenchIcon,
} from "lucide-react";
import type { ComponentProps } from "react";
import { Fragment, useEffect, useMemo, useState } from "react";

type Part = UIMessage["parts"][number];
type ReasoningPart = Extract<Part, { type: "reasoning" }>;
type ToolPart = Extract<Part, { type: "tool" }>;
type FilePart = Extract<Part, { type: "file" }>;
type TextPart = Extract<Part, { type: "text" }>;

export type MessagePartsProps = ComponentProps<"div"> & {
    message: UIMessage;
    status: ChatStatus;
    isLastMessage: boolean;
    onRetry?: () => void;
    userEdit?: {
        isEditing: boolean;
        draft: string;
        onDraftChange: (v: string) => void;
        onCancel: () => void;
        onSave: (text: string) => void;
    };
    /**
     * When true, render tool invocations in a verbose, debug-friendly format:
     * - tool step separators
     * - full input/output JSON blocks
     *
     * When false (default), render a cleaner, user-facing presentation.
     */
    debug?: boolean;
};

/**
 * Render AI SDK `UIMessage.parts` using AI Elements.
 */
export function MessageParts({
    className,
    message,
    status,
    isLastMessage,
    onRetry,
    userEdit,
    debug = false,
    ...props
}: MessagePartsProps) {
    // CRITICAL: Ensure message exists and has parts to avoid crash
    if (!message || !message.parts) {
        return null;
    }

    const normalizeReasoningText = (text: string) => {
        return text.includes("\\n") ? text.replaceAll("\\n", "\n") : text;
    };

    function ThoughtImageItem(props: {
        part: Extract<Part, { type: "file" }>;
        messageId: string;
        index: number;
    }) {
        const { part, messageId, index } = props;
        const mediaType = part.mediaType ?? "image/png";
        const filename = part.filename || `görsel-${index + 1}`;

        const uint8Array = (part as unknown as { uint8Array?: Uint8Array }).uint8Array;
        const blobUrl = useMemo(() => {
            if (!uint8Array) return null;
            if (!mediaType.startsWith("image/")) return null;
            try {
                const bytes = Uint8Array.from(uint8Array);
                const blob = new Blob([bytes], { type: mediaType });
                return URL.createObjectURL(blob);
            } catch {
                return null;
            }
        }, [mediaType, uint8Array]);

        useEffect(() => {
            return () => {
                if (blobUrl) URL.revokeObjectURL(blobUrl);
            };
        }, [blobUrl]);

        const imageUrl = (typeof part.url === "string" && part.url.length > 0
            ? part.url
            : blobUrl) as string | null;

        if (!imageUrl) return null;

        return (
            <ChainOfThoughtImage
                key={`${messageId}-thought-image-${index}`}
                caption={filename}
            >
                <img
                    alt={filename}
                    src={imageUrl}
                    className="max-h-80 w-auto max-w-full rounded-md object-contain"
                />
            </ChainOfThoughtImage>
        );
    }

    function AssistantImageCard(props: {
        part: Extract<Part, { type: "file" }>;
        index: number;
    }) {
        const { part, index } = props;
        const [open, setOpen] = useState(false);
        const [copyStatus, setCopyStatus] = useState<null | "copied" | "error">(null);

        const mediaType = part.mediaType ?? "image/png";
        const filename = part.filename || `görsel-${index + 1}`;

        const uint8Array = (part as unknown as { uint8Array?: Uint8Array }).uint8Array;
        const blobUrl = useMemo(() => {
            if (!uint8Array) return null;
            if (!mediaType.startsWith("image/")) return null;
            try {
                const bytes = Uint8Array.from(uint8Array);
                const blob = new Blob([bytes], { type: mediaType });
                return URL.createObjectURL(blob);
            } catch {
                return null;
            }
        }, [mediaType, uint8Array]);

        useEffect(() => {
            return () => {
                if (blobUrl) URL.revokeObjectURL(blobUrl);
            };
        }, [blobUrl]);

        const imageUrl = (typeof part.url === "string" && part.url.length > 0
            ? part.url
            : blobUrl) as string | null;

        async function copyToClipboard() {
            setCopyStatus(null);
            try {
                if (!imageUrl) throw new Error("Görsel URL'si eksik");
                const res = await fetch(imageUrl);
                const blob = await res.blob();
                const ClipboardItemCtor = (window as unknown as { ClipboardItem?: typeof ClipboardItem })
                    .ClipboardItem;
                if (!ClipboardItemCtor || !navigator.clipboard?.write) {
                    throw new Error("Bu tarayıcıda panoya görsel kopyalama desteklenmiyor");
                }
                await navigator.clipboard.write([new ClipboardItemCtor({ [blob.type]: blob })]);
                setCopyStatus("copied");
            } catch (err) {
                console.warn("[image] copy failed:", err);
                setCopyStatus("error");
            } finally {
                window.setTimeout(() => setCopyStatus(null), 1500);
            }
        }

        return (
            <>
                <div className="group relative w-full overflow-hidden rounded-2xl border bg-muted/10">
                    <button
                        type="button"
                        className="block w-full"
                        onClick={() => setOpen(true)}
                        aria-label="Görseli aç"
                    >
                        {imageUrl ? (
                            <img
                                alt={filename}
                                src={imageUrl}
                                className="w-full max-h-[520px] object-contain bg-muted/30"
                            />
                        ) : (
                            <div className="flex h-[260px] items-center justify-center text-muted-foreground text-sm">
                                Görsel kullanılamıyor
                            </div>
                        )}
                    </button>

                    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3 opacity-0 transition-opacity group-hover:opacity-100">
                        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-background/80 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
                            <ImageIcon className="size-3.5" />
                            <span className="truncate max-w-[220px]">{filename}</span>
                        </div>
                        <div className="pointer-events-auto flex items-center gap-1">
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="rounded-full bg-background/80 backdrop-blur"
                                onClick={() => setOpen(true)}
                                aria-label="Genişlet"
                            >
                                <Maximize2Icon className="size-3.5" />
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="rounded-full bg-background/80 backdrop-blur"
                                onClick={copyToClipboard}
                                aria-label="Görseli kopyala"
                                disabled={!imageUrl}
                            >
                                <CopyIcon className="size-3.5" />
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="rounded-full bg-background/80 backdrop-blur"
                                asChild
                                aria-label="Görseli indir"
                                disabled={!imageUrl}
                            >
                                <a href={imageUrl ?? undefined} download={filename}>
                                    <DownloadIcon className="size-3.5" />
                                </a>
                            </Button>
                        </div>
                    </div>

                    {copyStatus && (
                        <div className="absolute bottom-3 right-3 rounded-full bg-background/80 px-3 py-1 text-xs backdrop-blur">
                            {copyStatus === "copied" ? "Kopyalandı" : "Kopyalanamadı"}
                        </div>
                    )}
                </div>

                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogContent className="w-[96vw] max-w-[min(96vw,1200px)] sm:max-w-[min(96vw,1400px)]">
                        <DialogHeader>
                            <DialogTitle className="truncate">{filename}</DialogTitle>
                        </DialogHeader>
                        <div className="flex max-h-[82vh] items-center justify-center overflow-hidden rounded-xl bg-muted/30">
                            {imageUrl ? (
                                <img
                                    alt={filename}
                                    src={imageUrl}
                                    className="max-h-[82vh] w-auto max-w-full object-contain"
                                />
                            ) : (
                                <div className="py-10 text-muted-foreground text-sm">Görsel kullanılamıyor</div>
                            )}
                        </div>
                        <DialogFooter>
                            <div className="flex w-full items-center justify-end gap-2">
                                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                    Kapat
                                </Button>
                                <Button type="button" variant="secondary" onClick={copyToClipboard} disabled={!imageUrl}>
                                    <CopyIcon className="mr-2 size-4" />
                                    Kopyala
                                </Button>
                                <Button type="button" asChild disabled={!imageUrl}>
                                    <a href={imageUrl ?? undefined} download={filename}>
                                        <DownloadIcon className="mr-2 size-4" />
                                        İndir
                                    </a>
                                </Button>
                            </div>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </>
        );
    }

    const sources = message.parts.filter(
        (p: Part) => p.type === "source-url" || p.type === "source-document"
    );

    const citationSources = useMemo(() => {
        const seen = new Set<string>();
        const out: Array<{ url: string; title: string }> = [];

        for (const part of sources) {
            if (!("url" in part)) continue;
            if (seen.has(part.url)) continue;
            seen.add(part.url);
            out.push({ url: part.url, title: part.title ?? part.url });
        }

        return out;
    }, [sources]);

    const showActions = message.role === "assistant" && isLastMessage;

    const userText = useMemo(() => {
        if (message.role !== "user") return "";
        return message.parts
            .filter((p: Part): p is TextPart => p.type === "text")
            .map((p: TextPart) => p.text)
            .join("")
            .trim();
    }, [message.parts, message.role]);

    const firstUserTextPartIndex = useMemo(() => {
        if (message.role !== "user") return -1;
        return message.parts.findIndex((p: Part) => p.type === "text");
    }, [message.parts, message.role]);

    const isEditingUser = Boolean(userEdit?.isEditing) && message.role === "user";
    const editDraft = isEditingUser ? userEdit!.draft : userText;

    const toolParts = useMemo(
        () => message.parts.filter((p: Part) => isToolOrDynamicToolUIPart(p)),
        [message.parts]
    );

    const reasoningParts = useMemo(
        () => message.parts.filter((p: Part) => p.type === "reasoning"),
        [message.parts]
    );

    const firstReasoningPartIndex = useMemo(() => {
        if (reasoningParts.length === 0) return -1;
        return message.parts.findIndex((p: Part) => p.type === "reasoning");
    }, [message.parts, reasoningParts.length]);

    const lastReasoningPartIndex = useMemo(() => {
        for (let i = message.parts.length - 1; i >= 0; i--) {
            if (message.parts[i]?.type === "reasoning") return i;
        }
        return -1;
    }, [message.parts]);

    const hasReasoning = useMemo(() => {
        if (reasoningParts.length === 0) return false;
        if (reasoningParts.some((p: Part) => p.type === "reasoning" && (p as ReasoningPart).text.trim().length > 0)) return true;
        return reasoningParts.some((p: Part) => p.type === "reasoning" && (p as ReasoningPart).state === "streaming");
    }, [reasoningParts]);

    const firstToolPartIndex = useMemo(() => {
        if (toolParts.length === 0) return -1;
        return message.parts.findIndex((p: Part) => isToolOrDynamicToolUIPart(p));
    }, [message.parts, toolParts.length]);

    const lastToolPartIndex = useMemo(() => {
        for (let i = message.parts.length - 1; i >= 0; i--) {
            if (isToolOrDynamicToolUIPart(message.parts[i])) return i;
        }
        return -1;
    }, [message.parts]);

    const lastThoughtPartIndex = useMemo(() => {
        return Math.max(lastToolPartIndex, lastReasoningPartIndex);
    }, [lastReasoningPartIndex, lastToolPartIndex]);

    const hasStreamingFinalTextAfterThought = useMemo(() => {
        if (lastThoughtPartIndex === -1) return false;
        for (let i = lastThoughtPartIndex + 1; i < message.parts.length; i++) {
            const p = message.parts[i];
            if (p?.type === "text" && p.state === "streaming") return true;
        }
        return false;
    }, [lastThoughtPartIndex, message.parts]);

    const [thoughtOpenOverride, setThoughtOpenOverride] = useState<boolean | null>(
        null
    );

    const shouldShowThoughtThread =
        !debug &&
        message.role === "assistant" &&
        (toolParts.length > 0 || hasReasoning);

    const autoThoughtOpen =
        shouldShowThoughtThread &&
        isLastMessage &&
        (status === "submitted" || status === "streaming") &&
        !hasStreamingFinalTextAfterThought;

    const thoughtOpen = shouldShowThoughtThread
        ? (thoughtOpenOverride ?? autoThoughtOpen)
        : false;

    const copyText = useMemo(() => {
        if (message.role !== "assistant") return null;
        const joined = message.parts
            .filter((p: Part): p is TextPart => p.type === "text")
            .map((p: TextPart) => p.text)
            .join("")
            .trim();
        return joined.length ? joined : null;
    }, [message.parts, message.role]);

    const lastTextPartIndex = useMemo(() => {
        if (!showActions) return -1;
        for (let i = message.parts.length - 1; i >= 0; i--) {
            if (message.parts[i]?.type === "text") return i;
        }
        return -1;
    }, [message.parts, showActions]);

    const toolStepLabelByPartIndex = useMemo(() => {
        let toolStep = 0;
        const labels = new Map<number, number>();

        for (let i = 0; i < message.parts.length; i++) {
            const part = message.parts[i];
            if (part?.type !== "step-start") continue;

            const nextStepIdx = message.parts
                .slice(i + 1)
                .findIndex((p: Part) => p.type === "step-start");
            const endExclusive =
                nextStepIdx === -1 ? message.parts.length : i + 1 + nextStepIdx;
            const stepSlice = message.parts.slice(i + 1, endExclusive);
            const stepHasTool = stepSlice.some((p: Part) => isToolOrDynamicToolUIPart(p));

            if (stepHasTool) {
                toolStep += 1;
                labels.set(i, toolStep);
            }
        }

        return labels;
    }, [message.parts]);

    const uniqueSourcesForHeader = useMemo(() => {
        const seen = new Set<string>();
        const out: typeof sources = [];
        for (const part of sources) {
            if ("url" in part) {
                if (seen.has(part.url)) continue;
                seen.add(part.url);
            } else {
                const mediaType =
                    "mediaType" in part && typeof part.mediaType === "string"
                        ? part.mediaType
                        : "unknown";
                const key = `${mediaType}:${part.title}`;
                if (seen.has(key)) continue;
                seen.add(key);
            }
            out.push(part);
        }
        return out;
    }, [sources]);

    const isOmittedFilePart = (file: FilePart) =>
        typeof file.url === "string" &&
        (file.url.startsWith("local-storage://omitted") ||
            file.url.startsWith("omitted://"));

    const shouldHideFilePart = (file: FilePart, index: number) => {
        const isImage = Boolean(file.mediaType?.startsWith("image/"));
        return (
            !debug &&
            shouldShowThoughtThread &&
            isImage &&
            lastThoughtPartIndex !== -1 &&
            index <= lastThoughtPartIndex
        );
    };

    const isStandaloneFilePart = (file: FilePart) => {
        const isImage = Boolean(file.mediaType?.startsWith("image/"));
        return isOmittedFilePart(file) || (isImage && message.role === "assistant");
    };

    return (
        <div className={cn("w-full", className)} {...props}>
            {message.parts.map((part: Part, i: number) => {
                switch (part.type) {
                    case "text": {
                        const isActionPart = showActions && i === lastTextPartIndex;
                        const msg = message as any;
                        const showMetadata = isActionPart && (hasTimestamp(message) || (msg.role === "assistant" && hasModel(message)));

                        if (msg.role === "user") {
                            if (i !== firstUserTextPartIndex) return null;

                            const trimmed = editDraft.trim();
                            const canSave = trimmed.length > 0 && trimmed !== userText;

                            return (
                                <Message key={`${message.id}-user-edit`} from={message.role}>
                                    <MessageContent
                                        className={cn(
                                            isEditingUser && "w-full max-w-3xl py-4"
                                        )}
                                    >
                                        {isEditingUser ? (
                                            <div className="flex flex-col gap-3">
                                                <textarea
                                                    className={cn(
                                                        "w-full resize-none bg-transparent text-base leading-6 outline-none",
                                                        "min-h-[120px]"
                                                    )}
                                                    value={editDraft}
                                                    onChange={(e) => userEdit?.onDraftChange(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Escape") {
                                                            e.preventDefault();
                                                            userEdit?.onCancel();
                                                        }
                                                        if (
                                                            e.key === "Enter" &&
                                                            (e.metaKey || e.ctrlKey) &&
                                                            canSave
                                                        ) {
                                                            e.preventDefault();
                                                            userEdit?.onSave(trimmed);
                                                        }
                                                    }}
                                                    rows={Math.min(12, Math.max(2, Math.ceil(editDraft.length / 60)))}
                                                />
                                                <div className="flex items-center justify-end gap-2 pt-1">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        className="h-9 rounded-full px-4"
                                                        onClick={() => {
                                                            userEdit?.onCancel();
                                                        }}
                                                    >
                                                        İptal
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        className="h-9 rounded-full px-4"
                                                        disabled={!canSave || status !== "ready"}
                                                        onClick={() => {
                                                            if (!canSave) return;
                                                            userEdit?.onSave(trimmed);
                                                        }}
                                                    >
                                                        Gönder
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <MessageResponse>{userText || part.text}</MessageResponse>
                                        )}
                                    </MessageContent>
                                </Message>
                            );
                        }

                        return (
                            <Message key={`${message.id}-text-${i}`} from={message.role}>
                                <MessageContent>
                                    {message.role === "assistant" && citationSources.length > 0 ? (
                                        <MarkdownWithCitations
                                            sources={citationSources}
                                        >
                                            {part.text}
                                        </MarkdownWithCitations>
                                    ) : (
                                        (<MessageResponse>{part.text}</MessageResponse>)
                                    )}
                                </MessageContent>
                                {showMetadata && (
                                    <div className="mt-2 flex items-center gap-2 text-muted-foreground text-xs">
                                        {hasTimestamp(message) && (
                                            <span className="flex items-center gap-1">
                                                <ClockIcon className="size-3" />
                                                {formatMessageTimestamp(message.timestamp)}
                                            </span>
                                        )}
                                        {hasModel(message) && (message as any).role === "assistant" && (
                                            <>
                                                {hasTimestamp(message) && <span>•</span>}
                                                <span className="truncate" title={(message as any).model}>
                                                    {(message as any).model.split("/").pop() || (message as any).model}
                                                </span>
                                            </>
                                        )}
                                    </div>
                                )}
                                {isActionPart && (
                                    <MessageActions>
                                        {onRetry && (
                                            <MessageAction label="Tekrar Dene" onClick={onRetry}>
                                                <RefreshCcwIcon className="size-3" />
                                            </MessageAction>
                                        )}
                                        <MessageAction
                                            label="Kopyala"
                                            onClick={() => {
                                                if (copyText) {
                                                    navigator.clipboard.writeText(copyText);
                                                }
                                            }}
                                        >
                                            <CopyIcon className="size-3" />
                                        </MessageAction>
                                    </MessageActions>
                                )}
                            </Message>
                        );
                    }

                    case "file": {
                        const filePart = part as FilePart;

                        if (shouldHideFilePart(filePart, i)) {
                            return null;
                        }

                        if (isStandaloneFilePart(filePart)) {
                            return (
                                <Message key={`${message.id}-file-${i}`} from={message.role}>
                                    <MessageAttachments className="mt-3">
                                        {isOmittedFilePart(filePart) ? (
                                            <div className="space-y-2 rounded-lg border bg-muted/20 px-3 py-2">
                                                <div className="flex items-center gap-2 text-sm">
                                                    {filePart.mediaType?.startsWith("image/") ? (
                                                        <ImageIcon className="size-4 shrink-0" />
                                                    ) : filePart.mediaType?.includes("pdf") ? (
                                                        <FileTextIcon className="size-4 shrink-0" />
                                                    ) : (
                                                        <FileIcon className="size-4 shrink-0" />
                                                    )}
                                                    <span className="truncate">{filePart.filename || "Ek"}</span>
                                                </div>
                                                <div className="text-muted-foreground text-xs">
                                                    İçerik kaydedilmedi. Yenilemeden sonra tekrar yükleyin.
                                                </div>
                                            </div>
                                        ) : (
                                            <AssistantImageCard part={filePart} index={i} />
                                        )}
                                    </MessageAttachments>
                                </Message>
                            );
                        }

                        let hasPreviousCompact = false;
                        for (let j = i - 1; j >= 0; j--) {
                            const prev = message.parts[j];
                            if (!prev || prev.type !== "file") break;
                            const prevFile = prev as FilePart;
                            if (shouldHideFilePart(prevFile, j)) continue;
                            if (isStandaloneFilePart(prevFile)) break;
                            hasPreviousCompact = true;
                            break;
                        }

                        if (hasPreviousCompact) {
                            return null;
                        }

                        const attachments: FilePart[] = [];
                        for (let j = i; j < message.parts.length; j++) {
                            const next = message.parts[j];
                            if (!next || next.type !== "file") break;
                            const nextFile = next as FilePart;
                            if (shouldHideFilePart(nextFile, j)) continue;
                            if (isStandaloneFilePart(nextFile)) break;
                            attachments.push(nextFile);
                        }

                        if (!attachments.length) return null;

                        return (
                            <Message key={`${message.id}-file-group-${i}`} from={message.role}>
                                <MessageAttachments className="mt-3">
                                    {attachments.map((attachment, attachmentIndex) => (
                                        <MessageAttachment
                                            key={`${message.id}-file-${i}-${attachmentIndex}`}
                                            data={attachment}
                                        />
                                    ))}
                                </MessageAttachments>
                            </Message>
                        );
                    }

                    case "reasoning": {
                        if (!debug) {
                            if (toolParts.length > 0) return null;
                            if (i !== firstReasoningPartIndex) return null;

                            return (
                                <ChainOfThought
                                    key={`${message.id}-thought-thread`}
                                    className="w-full pb-2"
                                    onOpenChange={setThoughtOpenOverride}
                                    open={thoughtOpen}
                                >
                                    <ChainOfThoughtHeader>Düşünce süreci</ChainOfThoughtHeader>
                                    <ChainOfThoughtContent>
                                        {message.parts
                                            .slice(
                                                Math.max(0, firstReasoningPartIndex),
                                                lastReasoningPartIndex === -1
                                                    ? message.parts.length
                                                    : lastReasoningPartIndex + 1
                                            )
                                            .map((p: Part, partIndexInSlice: number) => {
                                                const absoluteIndex =
                                                    Math.max(0, firstReasoningPartIndex) + partIndexInSlice;

                                                if (
                                                    p.type === "file" &&
                                                    typeof p.mediaType === "string" &&
                                                    p.mediaType.startsWith("image/") &&
                                                    !(
                                                        typeof p.url === "string" &&
                                                        (p.url.startsWith("omitted://") ||
                                                            p.url.startsWith("local-storage://omitted"))
                                                    )
                                                ) {
                                                    return (
                                                        <ThoughtImageItem
                                                            key={`${message.id}-thought-image-${absoluteIndex}`}
                                                            part={p}
                                                            messageId={message.id}
                                                            index={absoluteIndex}
                                                        />
                                                    );
                                                }

                                                if (p.type === "reasoning" && p.text.trim().length > 0) {
                                                    return (
                                                        <ChainOfThoughtStep
                                                            key={`${message.id}-reasoning-${absoluteIndex}`}
                                                            aria-label="Düşünme"
                                                            role="group"
                                                            status={
                                                                status === "streaming" &&
                                                                    isLastMessage &&
                                                                    message.role === "assistant" &&
                                                                    p.state === "streaming"
                                                                    ? "active"
                                                                    : "complete"
                                                            }
                                                            isLast={absoluteIndex === lastReasoningPartIndex}
                                                        >
                                                            <div className="text-muted-foreground text-xs [&_code]:text-[11px] [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-muted/60">
                                                                <MessageResponse>
                                                                    {normalizeReasoningText(p.text)}
                                                                </MessageResponse>
                                                            </div>
                                                        </ChainOfThoughtStep>
                                                    );
                                                }

                                                return null;
                                            })}
                                    </ChainOfThoughtContent>
                                </ChainOfThought>
                            );
                        }

                        const hasReasoningText = part.text.trim().length > 0;
                        if (!hasReasoningText && part.state !== "streaming") return null;

                        return (
                            <Reasoning
                                key={`${message.id}-reasoning-${i}`}
                                className="w-full"
                                isStreaming={
                                    status === "streaming" &&
                                    isLastMessage &&
                                    message.role === "assistant" &&
                                    part.state === "streaming"
                                }
                            >
                                <ReasoningTrigger />
                                <ReasoningContent>{part.text}</ReasoningContent>
                            </Reasoning>
                        );
                    }

                    case "step-start": {
                        if (!debug) {
                            return null;
                        }

                        const label = toolStepLabelByPartIndex.get(i);
                        if (!label) {
                            return null;
                        }

                        return (
                            <div
                                key={`${message.id}-step-${i}`}
                                className="my-3 flex items-center gap-3"
                            >
                                <div className="h-px flex-1 bg-border" />
                                <div className="text-muted-foreground text-xs">
                                    Araç adımı {label}
                                </div>
                                <div className="h-px flex-1 bg-border" />
                            </div>
                        );
                    }

                    default: {
                        if (isToolOrDynamicToolUIPart(part)) {
                            if (!debug) {
                                if (i !== firstToolPartIndex) return null;

                                return (
                                    <ChainOfThought
                                        key={`${message.id}-tool-summary`}
                                        className="w-full pb-2"
                                        onOpenChange={setThoughtOpenOverride}
                                        open={thoughtOpen}
                                    >
                                        <ChainOfThoughtHeader>Düşünce süreci</ChainOfThoughtHeader>
                                        <ChainOfThoughtContent>
                                            {message.parts.map((p: Part, partIndex: number) => {
                                                if (
                                                    p.type === "file" &&
                                                    partIndex <= lastThoughtPartIndex &&
                                                    typeof p.mediaType === "string" &&
                                                    p.mediaType.startsWith("image/") &&
                                                    !(
                                                        typeof p.url === "string" &&
                                                        (p.url.startsWith("omitted://") ||
                                                            p.url.startsWith("local-storage://omitted"))
                                                    )
                                                ) {
                                                    return (
                                                        <ThoughtImageItem
                                                            key={`${message.id}-thought-image-${partIndex}`}
                                                            part={p as FilePart}
                                                            messageId={message.id}
                                                            index={partIndex}
                                                        />
                                                    );
                                                }

                                                if (p.type === "reasoning") {
                                                    if ((p as ReasoningPart).text.trim().length === 0) return null;

                                                    return (
                                                        <ChainOfThoughtStep
                                                            key={`${message.id}-reasoning-${partIndex}`}
                                                            aria-label="Düşünme"
                                                            role="group"
                                                            status={
                                                                status === "streaming" &&
                                                                    isLastMessage &&
                                                                    message.role === "assistant" &&
                                                                    (p as ReasoningPart).state === "streaming"
                                                                    ? "active"
                                                                    : "complete"
                                                            }
                                                            className="pb-3"
                                                        >
                                                            <div className="text-muted-foreground text-xs [&_code]:text-[11px] [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-muted/60">
                                                                <MessageResponse>{normalizeReasoningText((p as ReasoningPart).text)}</MessageResponse>
                                                            </div>
                                                        </ChainOfThoughtStep>
                                                    );
                                                }

                                                if (!isToolOrDynamicToolUIPart(p)) return null;

                                                const tp = p;
                                                const toolName = getToolOrDynamicToolName(tp);
                                                const isWebSearch = toolName === "web_search";

                                                const webSearchActionType =
                                                    isWebSearch &&
                                                        tp.input &&
                                                        typeof tp.input === "object" &&
                                                        "action" in tp.input
                                                        ? (
                                                            tp.input as {
                                                                action?: { type?: string; query?: string; url?: string | null };
                                                            }
                                                        ).action?.type
                                                        : undefined;
                                                if (isWebSearch && webSearchActionType && webSearchActionType !== "search") {
                                                    return null;
                                                }

                                                const label =
                                                    isWebSearch
                                                        ? "Web araması"
                                                        : toolName === "getTime"
                                                            ? "Sunucu saatini al"
                                                            : toolName === "getWeather"
                                                                ? "Hava durumunu kontrol et"
                                                                : toolName === "summarizeAttachments"
                                                                    ? "Ekleri özetle"
                                                                    : toolName.replaceAll("_", " ");

                                                const Icon =
                                                    toolName === "web_search"
                                                        ? SearchIcon
                                                        : toolName === "getTime"
                                                            ? ClockIcon
                                                            : toolName === "getWeather"
                                                                ? CloudSunIcon
                                                                : toolName === "summarizeAttachments"
                                                                    ? FileTextIcon
                                                                    : WrenchIcon;

                                                const toolStatus: "complete" | "active" | "pending" =
                                                    tp.state === "output-available" || tp.state === "output-error"
                                                        ? "complete"
                                                        : tp.state === "input-streaming" || tp.state === "input-available"
                                                            ? "active"
                                                            : "pending";

                                                const query =
                                                    isWebSearch &&
                                                        tp.input &&
                                                        typeof tp.input === "object"
                                                        ? (tp.input as { action?: { query?: string } }).action
                                                            ?.query
                                                        : undefined;

                                                const hostnames =
                                                    isWebSearch &&
                                                        tp.output &&
                                                        typeof tp.output === "object"
                                                        ? (
                                                            (tp.output as {
                                                                sources?: Array<{ type?: string; url?: string }>;
                                                            }).sources ?? []
                                                        )
                                                            .map((s) => {
                                                                if (s?.type !== "url" || !s.url) return null;
                                                                try {
                                                                    return new URL(s.url).hostname;
                                                                } catch {
                                                                    return null;
                                                                }
                                                            })
                                                            .filter((h): h is string => Boolean(h))
                                                        : [];

                                                const seen = new Set<string>();
                                                const uniqHosts = hostnames.filter((h) => {
                                                    if (seen.has(h)) return false;
                                                    seen.add(h);
                                                    return true;
                                                });

                                                return (
                                                    <ChainOfThoughtStep
                                                        key={`${message.id}-toolstep-${partIndex}`}
                                                        className="pb-3"
                                                        icon={Icon}
                                                        label={label}
                                                        description={query}
                                                        status={toolStatus}
                                                    >
                                                        {uniqHosts.length > 0 && (
                                                            <ChainOfThoughtSearchResults>
                                                                {uniqHosts.slice(0, 8).map((h) => (
                                                                    <ChainOfThoughtSearchResult key={h}>
                                                                        {h}
                                                                    </ChainOfThoughtSearchResult>
                                                                ))}
                                                            </ChainOfThoughtSearchResults>
                                                        )}
                                                        {toolName === "web_search" &&
                                                            toolStatus === "complete" &&
                                                            uniqHosts.length === 0 && (
                                                                <div className="text-muted-foreground text-xs">
                                                                    Bu adım için kaynak bulunamadı.
                                                                </div>
                                                            )}
                                                        {"errorText" in tp && tp.errorText ? (
                                                            <div className="text-destructive text-xs">
                                                                {tp.errorText}
                                                            </div>
                                                        ) : null}
                                                    </ChainOfThoughtStep>
                                                );
                                            })}
                                        </ChainOfThoughtContent>
                                    </ChainOfThought>
                                );
                            }

                            const toolName = getToolOrDynamicToolName(part);
                            const title = "title" in part && part.title ? part.title : toolName;
                            const headerType =
                                part.type === "dynamic-tool"
                                    ? (`tool-${toolName}` as const)
                                    : part.type;

                            return (
                                <Fragment key={`${message.id}-${part.toolCallId}-${i}`}>
                                    <Tool defaultOpen={false}>
                                        <ToolHeader state={part.state} title={title} type={headerType} />
                                        <ToolContent>
                                            <ToolInput input={part.input} />
                                            <ToolOutput
                                                errorText={part.errorText}
                                                output={part.output}
                                            />
                                        </ToolContent>
                                    </Tool>
                                </Fragment>
                            );
                        }

                        return null;
                    }
                }
            })}
            {message.role === "assistant" && uniqueSourcesForHeader.length > 0 && (
                <Sources>
                    <SourcesTrigger count={uniqueSourcesForHeader.length} />
                    {uniqueSourcesForHeader.map((part, i) => (
                        <SourcesContent key={`${message.id}-source-${i}`}>
                            {"url" in part ? (
                                <Source href={part.url} title={part.title ?? part.url} />
                            ) : (
                                (<Source
                                    href="#"
                                    title={part.title}
                                    onClick={(e) => e.preventDefault()}
                                />)
                            )}
                        </SourcesContent>
                    ))}
                </Sources>
            )}
        </div>
    );
}
