import type { JournalTrade, OkxPositionCandidate } from "../../services/journalTypes";

/** "BTC-USDT-SWAP", "btc/usdt", "BTCUSDT" -> "BTCUSDT" */
export const normSymbol = (s: string) => s.toUpperCase().replace(/-SWAP$/, "").replace(/[^A-Z0-9]/g, "");

const near = (a: number | null | undefined, b: number | null | undefined, pct: number) =>
    a != null && b != null && b !== 0 && Math.abs(a - b) / Math.abs(b) <= pct / 100;

export interface MatchInfo {
    score: number;
    /** Same pair + side and opened within 2 hours — very probably the same trade. */
    likely: boolean;
}

/** How well an OKX position matches a hand-written journal trade. */
export function matchScore(ref: JournalTrade, c: OkxPositionCandidate): MatchInfo {
    const symbolEq = normSymbol(ref.symbol) === normSymbol(c.symbol);
    const sideEq = ref.side === c.side;
    const dtMin = Math.abs(new Date(ref.openedAt).getTime() - new Date(c.openedAt).getTime()) / 60_000;

    let score = 0;
    if (symbolEq) score += 3;
    if (sideEq) score += 2;
    if (dtMin <= 15) score += 3;
    else if (dtMin <= 120) score += 2;
    else if (dtMin <= 24 * 60) score += 1;
    if (near(ref.entryPrice, c.entryPrice, 0.5)) score += 1;
    if (near(ref.exitPrice, c.exitPrice, 0.5)) score += 1;

    return { score, likely: symbolEq && sideEq && dtMin <= 120 };
}
