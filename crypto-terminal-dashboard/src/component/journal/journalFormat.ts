/** Formatting helpers shared by the journal components. */

export function fmtUsd(v: number | null | undefined, opts: { sign?: boolean; digits?: number } = {}): string {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const digits = opts.digits ?? 2;
    const abs = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const sign = v < 0 ? "-" : opts.sign && v > 0 ? "+" : "";
    return `${sign}$${abs}`;
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}

/** Prices: keep precision for low-priced coins. */
export function fmtPrice(v: number | null | undefined): string {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const abs = Math.abs(v);
    const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 8;
    return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtPct(v: number | null | undefined, sign = false): string {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const s = sign && v > 0 ? "+" : "";
    return `${s}${v.toFixed(2)}%`;
}

export function fmtR(v: number | null | undefined): string {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return `${v > 0 ? "+" : ""}${v.toFixed(2)}R`;
}

export function fmtDuration(minutes: number | null | undefined): string {
    if (minutes === null || minutes === undefined) return "—";
    if (minutes < 60) return `${minutes}m`;
    const h = Math.floor(minutes / 60);
    if (h < 48) return `${h}h ${minutes % 60}m`;
    return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function fmtDateTime(iso: string | null | undefined): string {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    });
}

/** CSS class for a signed value. */
export function pnlClass(v: number | null | undefined): string {
    if (v === null || v === undefined || v === 0) return "";
    return v > 0 ? "pos" : "neg";
}

/** ISO string -> value for <input type="datetime-local"> in the browser's local time. */
export function isoToLocalInput(iso: string | null | undefined): string {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value (local time) -> ISO UTC string. */
export function localInputToIso(v: string): string | null {
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export type RangeKey = "7D" | "30D" | "90D" | "YTD" | "ALL";
export const RANGES: RangeKey[] = ["7D", "30D", "90D", "YTD", "ALL"];

/** Start of a period filter (ISO), or undefined for ALL. */
export function rangeStart(r: RangeKey): string | undefined {
    const now = new Date();
    switch (r) {
        case "7D": return new Date(now.getTime() - 7 * 86_400_000).toISOString();
        case "30D": return new Date(now.getTime() - 30 * 86_400_000).toISOString();
        case "90D": return new Date(now.getTime() - 90 * 86_400_000).toISOString();
        case "YTD": return new Date(now.getFullYear(), 0, 1).toISOString();
        case "ALL": return undefined;
    }
}
