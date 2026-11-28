/**
 * Single source of truth for liquidation-risk tiering, shared by
 * AccountRiskSummary (account-level widget) and OpenPosition (per-position
 * card). Previously each component had its own copy of these thresholds —
 * that's how a fix in one place (e.g. margin-utilization direction) stopped
 * matching the other. Centralizing here means one change propagates
 * everywhere it's used.
 */

export type Tier = "safe" | "warn" | "danger";

// Margin-utilization tiers (usedMargin / equity). Heuristic — not OKX's own
// account-level mgnRatio field (that field lives at the top of the
// /account/balance response, which the backend doesn't currently parse; only
// the per-currency `details[]` array is exposed).
export const MARGIN_WARN_PCT = 50;
export const MARGIN_DANGER_PCT = 80;

// Progress-to-liquidation tiers: % of the entry→liq price range the mark
// price has already traveled (0 = at entry, 100 = at liq). Deliberately NOT
// based on raw price-distance-to-liq — a fixed price-distance % conflates
// "this position is in trouble" with "this position just uses high leverage
// by design" (e.g. a 20x position sitting right at its entry price is only
// ~5% away from liq in raw price terms, yet hasn't moved an inch). Progress
// is leverage-normalized: it only climbs when price actually moves toward
// liq, regardless of what leverage got it there.
export const PROGRESS_WARN_PCT = 70;
export const PROGRESS_DANGER_PCT = 90;

// A position can have traveled far toward its OWN liq price while still
// being a tiny sliver of the account (e.g. $7 margin on a $124 account) —
// losing it wouldn't meaningfully dent the account. Below this equity share,
// a progress-danger position gets downgraded to "warn" for the
// *account-level* read (it's still shown as danger for the position's own
// progress read — see progressTierOf vs accountTierOf).
export const SIGNIFICANT_SHARE_PCT = 10;

export const SEVERITY_RANK: Record<Tier, number> = { safe: 0, warn: 1, danger: 2 };

export const TIER_LABEL: Record<Tier, string> = { safe: "SAFE", warn: "WATCH", danger: "DANGER" };

// Margin utilization is a *capacity* read (how much free margin is left as
// buffer against further adverse moves), not a price/liquidation-proximity
// read — reusing SAFE/WATCH/DANGER there implied "about to be liquidated"
// for what's really just "not much spare margin left to add or absorb
// losses". Separate wording keeps the two risk types from being conflated.
export const MARGIN_LABEL: Record<Tier, string> = { safe: "LOW", warn: "MED", danger: "HIGH" };

/** Shared "higher pct is worse" grading, used by both margin-utilization and liq-progress reads. */
function higherIsWorseTier(pct: number, warnPct: number, dangerPct: number): Tier {
    if (pct >= dangerPct) return "danger";
    if (pct >= warnPct) return "warn";
    return "safe";
}

/** Margin utilization: HIGHER pct is worse (more of your equity is locked up). */
export function marginTierOf(pct: number): Tier {
    return higherIsWorseTier(pct, MARGIN_WARN_PCT, MARGIN_DANGER_PCT);
}

/** Progress toward liquidation (% of the entry→liq range traveled): HIGHER pct is worse. Leverage-normalized — see PROGRESS_WARN_PCT comment. */
export function progressTierOf(progressPct: number): Tier {
    return higherIsWorseTier(progressPct, PROGRESS_WARN_PCT, PROGRESS_DANGER_PCT);
}

/**
 * Pure price-distance-to-liquidation: |mark - liq| / mark * 100. Kept as an
 * informational number (still worth showing — "how far in price terms")
 * but no longer drives any tier/color, since it conflates leverage choice
 * with actual risk. See progressTierOf for the metric that replaced it there.
 */
export function liqDistancePctOf(markPx: number, liqPx: number): number {
    if (!markPx || !liqPx) return 0;
    return (Math.abs(markPx - liqPx) / markPx) * 100;
}

/**
 * % of the way from entry price to liquidation price the mark has traveled.
 * 0 = at entry (or no adverse move), 100 = at liq. Clamped to [0, 100] so a
 * position that's moved favorably (away from liq) reads as 0, not negative.
 * Previously duplicated inline in okxMappers.ts and AccountRiskSummary.tsx —
 * centralized here since it's a risk calculation, not an OKX-mapping concern.
 */
export function liqProgressPctOf(entryPx: number, markPx: number, liqPx: number, isLong: boolean): number {
    if (!entryPx || !markPx || !liqPx || entryPx === liqPx) return 0;
    const totalRange = Math.abs(liqPx - entryPx);
    const traveled = isLong ? entryPx - markPx : markPx - entryPx;
    return Math.max(0, Math.min((traveled / totalRange) * 100, 100));
}

/**
 * Account-level read for one position: liq-progress, discounted by how much
 * of the account is actually riding on it. A progress-danger position with a
 * small equity share is downgraded to "warn" for THIS read — it's worth
 * watching, but losing it wouldn't be an account-threatening event.
 */
export function accountTierOf(progressPct: number, marginSharePct: number | null): Tier {
    const tier = progressTierOf(progressPct);
    if (tier !== "danger") return tier;
    if (marginSharePct === null) return tier; // no equity figure to weigh against — fall back to progress-only
    return marginSharePct >= SIGNIFICANT_SHARE_PCT ? "danger" : "warn";
}

export function worstTier(tiers: Tier[]): Tier {
    return tiers.reduce<Tier>((acc, t) => (SEVERITY_RANK[t] > SEVERITY_RANK[acc] ? t : acc), "safe");
}
