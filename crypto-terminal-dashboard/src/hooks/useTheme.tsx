import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type ThemeName = "dark" | "light";

const STORAGE_KEY = "ctd-theme";

interface ThemeContextValue {
    theme: ThemeName;
    toggleTheme: () => void;
    setTheme: (theme: ThemeName) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredTheme(): ThemeName {
    if (typeof window === "undefined") return "dark";
    const stored = window.localStorage.getItem(STORAGE_KEY);
    // Dark is the dashboard's original look — that stays the default for
    // anyone who hasn't explicitly flipped the toggle before, regardless of
    // OS-level light/dark preference.
    return stored === "light" ? "light" : "dark";
}

/**
 * Wraps the app, applies the active theme as `data-theme` on <html> (which is
 * what every CSS variable in index.css keys off of), and persists the user's
 * choice to localStorage so it survives a reload.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
    const [theme, setThemeState] = useState<ThemeName>(readStoredTheme);

    useEffect(() => {
        document.documentElement.setAttribute("data-theme", theme);
        window.localStorage.setItem(STORAGE_KEY, theme);
    }, [theme]);

    const value = useMemo<ThemeContextValue>(
        () => ({
            theme,
            toggleTheme: () => setThemeState((t) => (t === "dark" ? "light" : "dark")),
            setTheme: setThemeState,
        }),
        [theme]
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
    return ctx;
}
