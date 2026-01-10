"use client";

import { ThemeToggle } from "@/components/chat/ThemeToggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { PanelLeftIcon, PlusIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export type ChatHeaderProps = ComponentProps<"header"> & {
    title?: string;
    subtitle?: string;
    onNewChat?: () => void;
    canNewChat?: boolean;
    onToggleSidebar?: () => void;
    actions?: ReactNode;
};

/**
 * Minimal header for the chat screen.
 */
export function ChatHeader({
    className,
    title = "Çalışma Asistanı",
    subtitle = "AI Destekli Eğitim Portalı",
    onNewChat,
    canNewChat = true,
    onToggleSidebar,
    actions,
    ...props
}: ChatHeaderProps) {
    return (
        <header
            className={cn(
                "flex items-center justify-between gap-4 px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-color)]",
                className
            )}
            {...props}
        >
            <div className="flex items-center gap-3 min-w-0">
                <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={onToggleSidebar}
                    className="md:hidden"
                >
                    <PanelLeftIcon className="size-4" />
                </Button>
                <div className="min-w-0 flex flex-col gap-0.5">
                    <div className="truncate text-sm font-semibold tracking-tight text-[var(--text-color)]">
                        {title}
                    </div>
                    <div className="truncate text-[10px] font-medium uppercase tracking-wide text-[var(--text-color-muted)]/80">
                        {subtitle}
                    </div>
                </div>
            </div>

            <div className="flex items-center gap-1">
                <ThemeToggle />
                {actions}
                {onNewChat && (
                    <Button
                        disabled={!canNewChat}
                        onClick={onNewChat}
                        size="sm"
                        type="button"
                        variant="ghost"
                        className="h-8 px-2 text-[var(--text-color-muted)] hover:text-[var(--text-color)] hover:bg-[var(--button-bg-hover)] transition-colors"
                    >
                        <PlusIcon className="mr-1.5 size-3.5" />
                        <span className="text-xs font-medium">Yeni sohbet</span>
                    </Button>
                )}
            </div>
        </header>
    );
}
