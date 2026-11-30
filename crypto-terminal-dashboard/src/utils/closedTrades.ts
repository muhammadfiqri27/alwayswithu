import type { ShareCardData } from "../component/share-card/ShareCard";
import { getMoney } from "../currency/currencyStore";
import { fmtMoney, showsIdr } from "../currency/format";

/**
 * One closed OKX position (positions-history row) reduced to what the
 * Trading Journal cards and the share card need. Mirrors the mapping in
 * TradingHistoryList so both views show the same numbers.
 */
export interface ClosedTrade {
    key: string;
    instId: string;
    coin: string;
    isLong: boolean;
    lev: number;
    marginType: "Isolated" | "Cross";
    pnl: number;
    pnlPct: number;
    fee: number;
    margin: number;
    entryPrice: number;
    exitPrice: number;
    openTimeMs: number;
    closeTimeMs: number;
    durationMin: number;
}

type Raw = Record<string, string | undefined>;

const f = (v?: string) => {
    const n = parseFloat(v ?? "");
    return Number.isFinite(n) ? n : 0;
};

export function mapClosedTrade(t: Raw, idx: number): ClosedTrade {
    let isLong = t.posSide === "long";
    if (t.posSide === "short") isLong = false;
    else if (!t.posSide || t.posSide === "net") isLong = t.direction ? t.direction === "long" : t.side === "sell";

    const pnl = f(t.realizedPnl ?? t.pnl);
    const lev = parseInt(t.lever || "10", 10) || 10;
    const coin = (t.instId || "BTC-USDT").split("-")[0];
    const entryPrice = f(t.openAvgPx);
    const exitPrice = f(t.closeAvgPx);
    const pnlRatio = f(t.pnlRatio);
    const margin = pnlRatio !== 0
        ? Math.abs(pnl / pnlRatio)
        : (f(t.closeTotalPos || t.sz) * entryPrice * 0.01) / lev;
    const openTimeMs = parseInt(t.cTime || "0", 10) || 0;
    const closeTimeMs = parseInt(t.uTime || "0", 10) || openTimeMs;

    return {
        key: `${t.posId || coin}:${t.cTime || closeTimeMs}:${idx}`,
        instId: t.instId || `${coin}-USDT-SWAP`,
        coin,
        isLong,
        lev,
        marginType: t.mgnMode === "isolated" ? "Isolated" : "Cross",
        pnl,
        pnlPct: pnlRatio * 100,
        fee: Math.abs(f(t.fee)),
        margin,
        entryPrice,
        exitPrice,
        openTimeMs,
        closeTimeMs,
        durationMin: Math.max(Math.round((closeTimeMs - openTimeMs) / 60000), 1),
    };
}

/** Magnitude of a USD/USDT amount in the display currency (IDR or USD). The sign is added by the caller. */
export const fmtUsdAbs = (v: number, d = 2) => {
    const m = getMoney();
    return fmtMoney(v, m, { abs: true, ...(showsIdr(m) ? {} : { digits: d }) });
};

/** Prices keep precision for low-priced coins (DOGE 0.094309, BTC 82,750.80). */
export const fmtPx = (v: number) => {
    const abs = Math.abs(v);
    const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
    return v.toLocaleString("en-US", { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits });
};

export const fmtDur = (m: number) => {
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    if (h < 48) return `${h}h ${m % 60}m`;
    return `${Math.floor(h / 24)}d ${h % 24}h`;
};

export const fmtStamp = (ms: number) =>
    new Date(ms).toLocaleString("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Same payload TradingHistoryList passes to the share modal. */
export function toShareCardData(t: ClosedTrade): ShareCardData {
    return {
        coin: t.coin,
        pair: `${t.coin}/USDT`,
        side: t.isLong ? "LONG" : "SHORT",
        leverage: `${t.lev}x`,
        marginType: t.marginType,
        status: "CLOSED",
        pnlPct: t.pnlPct,
        pnlUsd: `${t.pnl > 0 ? "+" : t.pnl < 0 ? "-" : ""}${fmtUsdAbs(t.pnl)}`,
        entryPrice: fmtPx(t.entryPrice),
        exitLabel: "Exit price",
        exitPrice: fmtPx(t.exitPrice),
        stats: [
            { label: "Margin", value: fmtUsdAbs(t.margin), sensitive: true },
            { label: "Duration", value: fmtDur(t.durationMin) },
            { label: "Fee", value: fmtUsdAbs(t.fee), sensitive: true },
        ],
        timestamp: fmtStamp(t.closeTimeMs),
    };
}
