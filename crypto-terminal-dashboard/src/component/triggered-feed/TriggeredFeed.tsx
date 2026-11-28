import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { api } from "../../services/apiClient";
import renderCoinSvg from "../render-coin/RenderCoin";
import "../../style/TriggeredFeed.scss";

// How many of the most-recent closed positions to scan for a TP/SL trigger
// tag. Each scanned position costs one backend round-trip
// (OkxQueryService#positionRealizedEvents: a bills-archive call, plus —
// only when a closing bill is found — an orders-algo-history call), so this
// is kept small rather than scanning the full closed-history list.
const SCAN_LIMIT = 8;

type CloseReason = "tp" | "sl" | "manual";

interface FeedItem {
    key: string;
    instId: string;
    closeReason: CloseReason;
    pnl: number;
    ts: number;
}

function timeAgo(ts: number): string {
    if (!ts) return "";
    const diffMs = Date.now() - ts;
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
}

/**
 * Recent-activity feed of your most recently closed positions — shows EVERY
 * recent close (manual, Take Profit, or Stop Loss), not just TP/SL-tagged
 * ones. Previously this widget only listed closes where a TP/SL tag was
 * found via `positionRealizedEvents` (a bills-archive lookup), which meant
 * it stayed empty most of the time for anyone who mostly closes manually —
 * that lookup only ever narrows down *which* closes were automated, it
 * shouldn't gate whether a close shows up at all. Now every scanned close
 * renders immediately (using pnl/timestamp already in `closedPositionsHistory`,
 * no network wait needed) tagged "Manual Close" by default, then upgrades in
 * place to "Take Profit"/"Stop Loss" once the per-position lookup resolves.
 */
function TriggeredFeed() {
    const closedPositionsHistory = useSelector((state: RootState) => state.ws.closedPositionsHistory);

    const scanTargets = useMemo(() => {
        return [...(closedPositionsHistory || [])]
            .filter((p: any) => p?.instId && p?.posId && (p?.cTime || p?.uTime))
            .sort((a: any, b: any) => parseInt(b.uTime || b.cTime, 10) - parseInt(a.uTime || a.cTime, 10))
            .slice(0, SCAN_LIMIT);
    }, [closedPositionsHistory]);

    // Cache by posId: undefined = not looked up yet (renders as "manual" for
    // now), null = looked up, no TP/SL tag found (confirmed manual), "tp"/"sl"
    // = confirmed automated close.
    const [cache, setCache] = useState<Record<string, "tp" | "sl" | null>>({});
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const toFetch = scanTargets.filter((p: any) => !(p.posId in cache));
        if (toFetch.length === 0) return;

        let cancelled = false;
        setLoading(true);

        Promise.all(
            toFetch.map(async (p: any) => {
                const begin = parseInt(p.cTime || p.uTime, 10);
                const end = parseInt(p.uTime || p.cTime, 10);
                try {
                    const events = await api.getPositionRealizedEvents(p.instId, begin, end);
                    const tagged = (events || []).filter(
                        (e: any) => e?.triggerType === "tp" || e?.triggerType === "sl"
                    );
                    const last = tagged[tagged.length - 1];
                    return [p.posId, last ? (last.triggerType as "tp" | "sl") : null] as const;
                } catch {
                    // Fail-safe: treat as "no tag found" rather than break the feed —
                    // the item still shows (as Manual Close), just without upgrading.
                    return [p.posId, null] as const;
                }
            })
        ).then((results) => {
            if (cancelled) return;
            setCache((prev) => {
                const next = { ...prev };
                results.forEach(([posId, tag]) => {
                    next[posId] = tag;
                });
                return next;
            });
            setLoading(false);
        });

        return () => {
            cancelled = true;
        };
    }, [scanTargets, cache]);

    const feed = useMemo<FeedItem[]>(() => {
        return scanTargets
            .map((p: any): FeedItem => {
                const tag = cache[p.posId]; // undefined | null | "tp" | "sl"
                return {
                    key: p.posId,
                    instId: p.instId,
                    closeReason: tag === "tp" || tag === "sl" ? tag : "manual",
                    pnl: parseFloat(p?.realizedPnl || p?.pnl || "0") || 0,
                    ts: parseInt(p?.uTime || p?.cTime || "0", 10),
                };
            })
            .sort((a, b) => b.ts - a.ts);
    }, [scanTargets, cache]);

    const badgeLabel: Record<CloseReason, string> = {
        tp: "Take Profit",
        sl: "Stop Loss",
        manual: "Manual Close",
    };

    return (
        <div className="triggered-feed-wrapper">
            <div className="tf-top-bar">
                <div className="title-group">
                    <span className="section-title">RECENT ACTIVITY</span>
                    {loading && <span className="tf-loading">checking…</span>}
                </div>
            </div>

            <div className="tf-list">
                {feed.length === 0 ? (
                    <div className="tf-empty">No recent closed positions</div>
                ) : (
                    feed.map((it) => {
                        const symbol = it.instId.split("-")[0];
                        return (
                            <div key={it.key} className="tf-item">
                                <div className="tf-coin">{renderCoinSvg(symbol, 26)}</div>
                                <div className="tf-body">
                                    <div className="tf-row1">
                                        <span className="tf-pair">{it.instId.replace("-SWAP", "")}</span>
                                        <span className={`tf-badge ${it.closeReason}`}>
                                            {badgeLabel[it.closeReason]}
                                        </span>
                                    </div>
                                    <div className="tf-row2">
                                        <span className={`tf-pnl ${it.pnl >= 0 ? "g" : "r"}`}>
                                            {it.pnl >= 0 ? "+" : "-"}$
                                            {Math.abs(it.pnl).toLocaleString("en-US", {
                                                minimumFractionDigits: 2,
                                                maximumFractionDigits: 2,
                                            })}
                                        </span>
                                        <span className="tf-time">{timeAgo(it.ts)}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}

export default TriggeredFeed;
