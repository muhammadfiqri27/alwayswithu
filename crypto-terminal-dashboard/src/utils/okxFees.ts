/**
 * Fee and position-tier types for the calculator, plus the pure lookups. Mirrors the Worker's
 * features/okxfees.ts (the Worker parses OKX; the dashboard only reads its clean JSON).
 */

/** Costs as positive fractions of notional (0.0005 = 0.05%). Negative = rebate. */
export interface FeeCost {
    maker: number;
    taker: number;
}

/** OKX regular-tier USDT-margined futures rates, used when the account's own rates are unavailable. */
export const DEFAULT_FEE: FeeCost = { maker: 0.0002, taker: 0.0005 };

export interface PositionTier {
    minSz: number;
    maxSz: number;
    mmr: number;
    maxLever: number;
}

/** The tier a notional (USDT) falls into. Above the last tier, the last tier applies. */
export function tierFor(notional: number, tiers: PositionTier[]): PositionTier | null {
    if (tiers.length === 0 || !(notional >= 0)) return null;
    const sorted = [...tiers].sort((a, b) => a.minSz - b.minSz);
    return sorted.find((t) => notional >= t.minSz && notional <= t.maxSz) ?? sorted[sorted.length - 1];
}
