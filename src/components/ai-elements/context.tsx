"use client";

import { Button } from "@/components/ui/button";
import {
    HoverCard,
    HoverCardContent,
    HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/cn";
import { type ComponentProps, createContext, useContext } from "react";

type ContextSchema = {
    usedTokens: number;
    maxOutputTokens: number;
    usage?: any;
    modelId?: string;
};

const ContextContext = createContext<ContextSchema | null>(null);

const useContextValue = () => {
    const context = useContext(ContextContext);
    if (!context) {
        throw new Error("Context components must be used within Context");
    }
    return context;
};

export type ContextProps = ComponentProps<typeof HoverCard> & ContextSchema;

export const Context = ({
    usedTokens,
    maxOutputTokens,
    usage,
    modelId,
    ...props
}: ContextProps) => (
    <ContextContext.Provider
        value={{
            usedTokens,
            maxOutputTokens,
            usage,
            modelId,
        }}
    >
        <HoverCard closeDelay={0} openDelay={0} {...props} />
    </ContextContext.Provider>
);

const ContextIcon = () => {
    const { usedTokens, maxOutputTokens } = useContextValue();
    const radius = 10;
    const circumference = 2 * Math.PI * radius;
    const usedPercent = Math.min(1, usedTokens / (maxOutputTokens || 1));
    const dashOffset = circumference * (1 - usedPercent);

    return (
        <svg
            aria-label="Model context usage"
            height="20"
            role="img"
            viewBox="0 0 24 24"
            width="20"
            className="text-current"
        >
            <circle
                cx="12"
                cy="12"
                fill="none"
                opacity="0.25"
                r={radius}
                stroke="currentColor"
                strokeWidth="2"
            />
            <circle
                cx="12"
                cy="12"
                fill="none"
                opacity="0.7"
                r={radius}
                stroke="currentColor"
                strokeDasharray={`${circumference} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                strokeWidth="2"
                style={{ transformOrigin: "center", transform: "rotate(-90deg)" }}
            />
        </svg>
    );
};

export type ContextTriggerProps = ComponentProps<typeof Button>;

export const ContextTrigger = ({ children, ...props }: ContextTriggerProps) => {
    const { usedTokens, maxOutputTokens } = useContextValue();
    const usedPercent = usedTokens / (maxOutputTokens || 1);
    const renderedPercent = new Intl.NumberFormat("tr-TR", {
        style: "percent",
        maximumFractionDigits: 1,
    }).format(usedPercent);

    return (
        <HoverCardTrigger asChild>
            {children ?? (
                <Button type="button" variant="ghost" className="h-8 gap-2 px-2" {...props}>
                    <span className="font-medium text-xs text-muted-foreground">
                        {renderedPercent}
                    </span>
                    <ContextIcon />
                </Button>
            )}
        </HoverCardTrigger>
    );
};

export type ContextContentProps = ComponentProps<typeof HoverCardContent>;

export const ContextContent = ({
    className,
    ...props
}: ContextContentProps) => (
    <HoverCardContent
        className={cn("min-w-60 divide-y overflow-hidden p-0", className)}
        {...props}
    />
);

export const ContextContentHeader = ({
    children,
    className,
    ...props
}: ComponentProps<"div">) => {
    const { usedTokens, maxOutputTokens } = useContextValue();
    const usedPercent = usedTokens / (maxOutputTokens || 1);
    const displayPct = new Intl.NumberFormat("tr-TR", {
        style: "percent",
        maximumFractionDigits: 1,
    }).format(usedPercent);
    const used = new Intl.NumberFormat("tr-TR", {
        notation: "compact",
    }).format(usedTokens);
    const total = new Intl.NumberFormat("tr-TR", {
        notation: "compact",
    }).format(maxOutputTokens);

    return (
        <div className={cn("w-full space-y-2 p-3", className)} {...props}>
            {children ?? (
                <>
                    <div className="flex items-center justify-between gap-3 text-xs">
                        <p>{displayPct}</p>
                        <p className="font-mono text-muted-foreground">
                            {used} / {total}
                        </p>
                    </div>
                    <div className="space-y-2">
                        <Progress className="bg-muted h-1" value={usedPercent * 100} />
                    </div>
                </>
            )}
        </div>
    );
};

export const ContextContentBody = ({
    children,
    className,
    ...props
}: ComponentProps<"div">) => (
    <div className={cn("w-full p-3", className)} {...props}>
        {children}
    </div>
);

export const ContextContentFooter = ({
    children,
    className,
    ...props
}: ComponentProps<"div">) => {
    return (
        <div
            className={cn(
                "flex w-full items-center justify-between gap-3 bg-secondary/50 p-3 text-[10px]",
                className
            )}
            {...props}
        >
            {children ?? (
                <span className="text-muted-foreground italic">Model bağlam kullanımı</span>
            )}
        </div>
    );
};

export const ContextInputUsage = ({
    className,
    children,
    ...props
}: ComponentProps<"div">) => {
    const { usage } = useContextValue();
    const inputTokens = usage?.inputTokens ?? 0;

    if (children) return <>{children}</>;
    if (!inputTokens) return null;

    return (
        <div className={cn("flex items-center justify-between text-xs", className)} {...props}>
            <span className="text-muted-foreground">Giriş</span>
            <span>{new Intl.NumberFormat("tr-TR").format(inputTokens)} jeton</span>
        </div>
    );
};

export const ContextOutputUsage = ({
    className,
    children,
    ...props
}: ComponentProps<"div">) => {
    const { usage } = useContextValue();
    const outputTokens = usage?.outputTokens ?? 0;

    if (children) return <>{children}</>;
    if (!outputTokens) return null;

    return (
        <div className={cn("flex items-center justify-between text-xs", className)} {...props}>
            <span className="text-muted-foreground">Çıkış</span>
            <span>{new Intl.NumberFormat("tr-TR").format(outputTokens)} jeton</span>
        </div>
    );
};
