import { cn } from "@/lib/cn";
import type { ComponentProps, HTMLProps, ReactNode } from "react";

type SuggestionsProps = {
    children: ReactNode;
    className?: string;
} & HTMLProps<HTMLDivElement>;

function Suggestions({ children, className, ...props }: SuggestionsProps) {
    return (
        <div
            className={cn("flex w-full flex-col gap-2 p-4", className)}
            {...props}
        >
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-color-muted)]">
                Önerilen Sorular
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {children}
            </div>
        </div>
    );
}

type SuggestionProps = {
    children: ReactNode;
    className?: string;
} & ComponentProps<"button">;

function Suggestion({ children, className, ...props }: SuggestionProps) {
    return (
        <button
            type="button"
            className={cn(
                "flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] px-4 py-3 text-left text-sm text-[var(--text-color)] transition-colors hover:bg-[var(--button-bg-hover)]",
                className
            )}
            {...props}
        >
            <span>{children}</span>
        </button>
    );
}

export { Suggestion, Suggestions };
