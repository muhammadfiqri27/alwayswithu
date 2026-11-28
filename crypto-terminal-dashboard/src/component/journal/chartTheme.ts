import { useMemo } from "react";
import { useTheme } from "../../hooks/useTheme";

// Canvas can't resolve CSS var(), and reading getComputedStyle during render
// races ThemeProvider (it sets data-theme in an effect that runs AFTER child
// renders), so the chart palette mirrors the tokens in index.css per theme.
// Keep these in sync with :root / [data-theme="light"] there.
export const CHART_TOKENS = {
    dark: { green: "#00c076", red: "#f5384e", purple: "#9c6eff", blue: "#4a9eff", gold: "#f5a623", text2: "#8892a4", text3: "#737e9c", border: "#1f2535", bg1: "#0d0f14" },
    light: { green: "#04945e", red: "#d81b3f", purple: "#6d3fe0", blue: "#1c6fe0", gold: "#b3720a", text2: "#40465c", text3: "#656b82", border: "#e1e3ec", bg1: "#fbfbfe" },
} as const;

export function useChartTheme() {
    const { theme } = useTheme();
    return useMemo(() => ({ theme, ...CHART_TOKENS[theme] }), [theme]);
}

export type ChartTheme = ReturnType<typeof useChartTheme>;
