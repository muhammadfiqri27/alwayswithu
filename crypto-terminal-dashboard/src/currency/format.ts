/**
 * Money formatting shared by every component.
 *
 * All amounts in the app are USD/USDT numbers (that is what OKX reports). The display currency only
 * changes how they are shown: "idr" multiplies by the USDT/IDR rate (see currencyStore.ts), "usd" leaves
 * them alone. Coin prices (BTC 65,000), percentages and R:R are not money amounts and never go through here.
 */
export type Currency = "idr" | "usd";

export interface MoneyCtx {
    currency: Currency;
    /** Rupiah per 1 USDT; null = no rate available yet (IDR then falls back to showing USD). */
    kurs: number | null;
}

export interface MoneyOpts {
    /** Always show "+" for positive amounts (negatives always show "-"). */
    sign?: boolean;
    /** Drop the sign (magnitude only). */
    abs?: boolean;
    /** Decimals: default 2 for USD, 0 for IDR. */
    digits?: number;
    /** Short form: $1.2K / $3.4M, Rp2,5jt / Rp1,2M. */
    compact?: boolean;
}

/** IDR is only shown when there is a rate to convert with; otherwise the amount stays in USD. */
export const showsIdr = (m: MoneyCtx): boolean => m.currency === "idr" && m.kurs !== null && m.kurs > 0;

const num = (v: number, locale: string, digits: number) =>
    v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

function compactBody(abs: number, idr: boolean): string {
    if (idr) {
        if (abs >= 1e12) return `${num(abs / 1e12, "id-ID", 2)}T`;
        if (abs >= 1e9) return `${num(abs / 1e9, "id-ID", 2)}M`;
        if (abs >= 1e6) return `${num(abs / 1e6, "id-ID", abs >= 1e8 ? 0 : 2)}jt`;
        if (abs >= 1e4) return `${num(abs / 1e3, "id-ID", 0)}rb`;
        return num(abs, "id-ID", 0);
    }
    if (abs >= 1e9) return `${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${(abs / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${(abs / 1e3).toFixed(1)}K`;
    return abs.toFixed(0);
}

/** `usd` is the amount in USD/USDT. */
export function fmtMoney(usd: number, m: MoneyCtx, o: MoneyOpts = {}): string {
    if (!Number.isFinite(usd)) return "—";
    const idr = showsIdr(m);
    const v = idr ? usd * (m.kurs as number) : usd;
    const digits = o.digits ?? (idr ? 0 : 2);
    const abs = Math.abs(v);
    const body = o.compact ? compactBody(abs, idr) : num(abs, idr ? "id-ID" : "en-US", digits);
    const isZero = Number(abs.toFixed(digits)) === 0;
    const sign = o.abs || isZero ? "" : v < 0 ? "-" : o.sign ? "+" : "";
    return `${sign}${idr ? "Rp" : "$"}${body}`;
}

/** Same as fmtMoney for a signed delta that should always carry its sign ("+$1.20", "-$0.50"). */
export const fmtSigned = (usd: number, m: MoneyCtx, o: MoneyOpts = {}): string => fmtMoney(usd, m, { ...o, sign: true });
