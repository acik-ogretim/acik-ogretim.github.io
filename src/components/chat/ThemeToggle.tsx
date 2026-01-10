"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Moon, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

type Theme = "light" | "dark" | "sepia";

const THEME_STORAGE_KEY = "theme";

export function ThemeToggle({ className }: { className?: string }) {
    const [theme, setTheme] = useState<Theme>("dark");
    const [isReady, setIsReady] = useState(false);

    const applyTheme = useCallback((value: Theme) => {
        const root = document.documentElement;
        root.setAttribute("data-theme", value);
        localStorage.setItem(THEME_STORAGE_KEY, value);
        setTheme(value);
    }, []);

    useEffect(() => {
        const stored = localStorage.getItem(THEME_STORAGE_KEY) as Theme;
        const initialTheme: Theme = (stored === "light" || stored === "dark" || stored === "sepia") ? stored : "dark";

        applyTheme(initialTheme);
        setIsReady(true);
    }, [applyTheme]);

    const handleToggle = () => {
        const nextTheme: Theme = theme === "dark" ? "light" : theme === "light" ? "sepia" : "dark";
        applyTheme(nextTheme);
    };

    return (
        <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={cn("rounded-md", className)}
            onClick={handleToggle}
            aria-label="Temayı değiştir"
        >
            {isReady && theme === "dark" ? (
                <Sun className="size-4" />
            ) : theme === "light" ? (
                <Moon className="size-4" />
            ) : (
                <Sun className="size-4 text-amber-600" />
            )}
        </Button>
    );
}
