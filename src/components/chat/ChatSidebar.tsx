"use client";

import { PlusIcon, SearchIcon, SettingsIcon, Trash2Icon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/cn";

type ChatSummary = {
    id: string;
    title: string;
    createdAt: number;
};

export function ChatSidebar(props: {
    activeChatId: string | null;
    sessions: ChatSummary[];
    onSelectChat: (id: string) => void;
    onNewChat: () => void;
    onDeleteChat: (id: string) => void;
    onSettings?: () => void;
    className?: string;
}) {
    const [filter, setFilter] = useState("");
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    const filtered = useMemo(() => {
        const q = filter.trim().toLowerCase();
        if (!q) return props.sessions;
        return props.sessions.filter((c) => c.title.toLowerCase().includes(q));
    }, [props.sessions, filter]);

    const groupedChats = useMemo(() => {
        const groups: Record<string, ChatSummary[]> = {
            "Bugün": [],
            "Dün": [],
            "Önceki 7 Gün": [],
            "Önceki 30 Gün": [],
            "Daha Eski": [],
        };

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const last7Days = new Date(today);
        last7Days.setDate(last7Days.getDate() - 7);
        const last30Days = new Date(today);
        last30Days.setDate(last30Days.getDate() - 30);

        filtered.forEach((chat) => {
            const chatDate = new Date(chat.createdAt);
            if (chatDate >= today) {
                groups["Bugün"].push(chat);
            } else if (chatDate >= yesterday) {
                groups["Dün"].push(chat);
            } else if (chatDate >= last7Days) {
                groups["Önceki 7 Gün"].push(chat);
            } else if (chatDate >= last30Days) {
                groups["Önceki 30 Gün"].push(chat);
            } else {
                groups["Daha Eski"].push(chat);
            }
        });

        return groups;
    }, [filtered]);

    return (
        <>
            <aside
                className={cn(
                    "flex h-full w-[280px] flex-col border-r bg-[var(--bg-color)] z-30",
                    props.className
                )}
            >
                <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3">
                    <div className="text-sm font-semibold tracking-tight text-[var(--text-color)]">
                        Geçmiş
                    </div>
                    <Button
                        onClick={props.onNewChat}
                        variant="ghost"
                        size="icon-xs"
                        className="text-[var(--text-color-muted)] hover:text-[var(--text-color)]"
                        title="Yeni Sohbet"
                    >
                        <PlusIcon className="size-4" />
                    </Button>
                </div>

                <div className="px-4 py-3">
                    <div className="relative">
                        <SearchIcon className="absolute left-3 top-2.5 size-3.5 text-[var(--text-color-muted)]" />
                        <input
                            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-bg)] pl-9 pr-3 py-2 text-sm outline-none placeholder:text-[var(--text-color-muted)] focus:border-[var(--primary-color)] transition-all"
                            placeholder="Ara..."
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
                    {filtered.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                            <p className="text-xs text-[var(--text-color-muted)]">Sohbet bulunamadı</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-6 pt-2">
                            {Object.entries(groupedChats).map(([label, group]) => {
                                if (group.length === 0) return null;
                                return (
                                    <div key={label} className="flex flex-col gap-1">
                                        <div className="px-3 text-[10px] font-semibold text-[var(--text-color-muted)] uppercase tracking-wider mb-1">
                                            {label}
                                        </div>
                                        {group.map((c) => {
                                            const active = c.id === props.activeChatId;
                                            return (
                                                <div
                                                    key={c.id}
                                                    className={cn(
                                                        "group relative flex items-center gap-2 rounded-xl px-3 py-2 transition-colors cursor-pointer",
                                                        active
                                                            ? "bg-[var(--button-bg-hover)] text-[var(--text-color)]"
                                                            : "text-[var(--text-color-muted)] hover:bg-[var(--button-bg)] hover:text-[var(--text-color)]"
                                                    )}
                                                    onClick={() => props.onSelectChat(c.id)}
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="truncate text-sm font-medium pr-6">
                                                            {c.title}
                                                        </div>
                                                    </div>

                                                    <Button
                                                        aria-label="Sil"
                                                        className={cn(
                                                            "absolute right-2 h-7 w-7 p-0 opacity-0 transition-all group-hover:opacity-100",
                                                            active
                                                                ? "text-[var(--text-color)] hover:bg-[var(--bg-color)]"
                                                                : "text-[var(--text-color-muted)] hover:bg-[var(--button-bg-hover)] hover:text-red-500"
                                                        )}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setConfirmDeleteId(c.id);
                                                        }}
                                                        type="button"
                                                        variant="ghost"
                                                    >
                                                        <Trash2Icon className="size-3.5" />
                                                    </Button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="border-t border-[var(--border-color)] p-3">
                    <Button
                        variant="ghost"
                        className="w-full justify-start gap-2 text-[var(--text-color-muted)] hover:text-[var(--text-color)]"
                        onClick={props.onSettings}
                    >
                        <SettingsIcon className="size-4" />
                        <span className="text-sm font-medium">Ayarlar</span>
                    </Button>
                </div>
            </aside>

            <Dialog
                open={Boolean(confirmDeleteId)}
                onOpenChange={(open) => {
                    if (!open) setConfirmDeleteId(null);
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Sohbeti sil?</DialogTitle>
                        <DialogDescription>
                            Bu işlem geri alınamaz. Sohbet kalıcı olarak silinecektir.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setConfirmDeleteId(null)}
                        >
                            İptal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={() => {
                                if (confirmDeleteId) {
                                    props.onDeleteChat(confirmDeleteId);
                                    setConfirmDeleteId(null);
                                }
                            }}
                        >
                            Sil
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
