/** Formatting helpers for the price chip/popover. */

export const num = (v?: string | number | null): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : parseFloat(v);
    return Number.isFinite(n) ? n : null;
};

export const usd = (v: number | null, digits = 2) =>
    v === null ? "—" : `$${v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

export const plain = (v: number | null, digits = 2) =>
    v === null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** $1.2B / $845.3M / $12.4K */
export const compactUsd = (v: number | null) => {
    if (v === null) return "—";
    const abs = Math.abs(v);
    if (abs >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
    return `$${v.toFixed(0)}`;
};

export const signedPct = (v: number | null, digits = 2) =>
    v === null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%`;

/** hh:mm:ss until `targetMs` (never negative). */
export const countdown = (targetMs: number | null, nowMs: number) => {
    if (targetMs === null) return "—";
    const s = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
