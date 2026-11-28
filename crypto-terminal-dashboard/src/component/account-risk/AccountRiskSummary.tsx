import { useMemo } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import renderCoinSvg from "../render-coin/RenderCoin";
import {
    accountTierOf,
    progressTierOf,
    marginTierOf,
    liqDistancePctOf,
    liqProgressPctOf,
    MARGIN_LABEL,
} from "../../utils/riskTiers";
import "../../style/AccountRiskSummary.scss";

interface RiskRow {
    posId: string;
    instId: string;
    symbol: string;
    side: "LONG" | "SHORT";
    markPx: number;
    liqPx: number;
    distancePct: number;
    progressPct: number;
    marginSharePct: number | null;
}

function AccountRiskSummary() {
    const activePositions = useSelector((state: RootState) => state.ws.activePositions);
    const balanceData = useSelector((state: RootState) => state.ws.balanceData);

    const eqUsd = useMemo(() => {
        if (!balanceData) return null;
        const v = parseFloat(balanceData.eqUsd || "0");
        return v || null;
    }, [balanceData]);

    const rows = useMemo<RiskRow[]>(() => {
        return (activePositions || [])
            .map((p: any): RiskRow | null => {
                const entryPx = parseFloat(p?.avgPx || "0");
                const markPx = parseFloat(p?.markPx || "0");
                const liqPx = parseFloat(p?.liqPx || "0");
                if (!markPx || !liqPx) return null; // no liq price = e.g. cross margin w/o isolated liq — skip rather than show a bogus 0%
                const distancePct = liqDistancePctOf(markPx, liqPx);
                const isLong = p?.posSide === "long" || parseFloat(p?.pos || "0") > 0;
                // Leverage-normalized progress toward liq (0 = at entry, 100 = at
                // liq) — see riskTiers.ts for why this drives severity instead of
                // raw distancePct (which just reflects leverage choice on its own).
                const progressPct = liqProgressPctOf(entryPx, markPx, liqPx, isLong);
                const margin = parseFloat(p?.margin || "0");
                const marginSharePct = eqUsd ? (margin / eqUsd) * 100 : null;
                return {
                    posId: p?.posId || p?.instId,
                    instId: p?.instId || "",
                    symbol: p?.instId ? p.instId.split("-")[0] : "?",
                    side: isLong ? "LONG" : "SHORT",
                    markPx,
                    liqPx,
                    distancePct,
                    progressPct,
                    marginSharePct,
                };
            })
            .filter((r): r is RiskRow => r !== null)
            .sort((a, b) => b.progressPct - a.progressPct); // most progressed toward liq (worst) first
    }, [activePositions, eqUsd]);

    const marginInfo = useMemo(() => {
        if (!balanceData || !eqUsd) return null;
        const usedMargin = parseFloat(balanceData.frozenBal || "0");
        return { pct: (usedMargin / eqUsd) * 100, usedMargin, eqUsd };
    }, [balanceData, eqUsd]);
    const marginPct = marginInfo?.pct ?? null;

    const marginTier = marginPct !== null ? marginTierOf(marginPct) : "safe";
    // Header badge mirrors margin utilization — the number actually shown
    // right below it — instead of the worst per-position liq-proximity tier.
    // Previously these were two different metrics, so the badge could read
    // "WATCH" while the margin bar underneath it was green, which read as
    // a bug rather than two independent risk reads.
    const overallTier = marginTier;

    return (
        <div className="risk-summary-wrapper">
            <div className="rs-top-bar">
                <span className="section-title">ACCOUNT RISK</span>
                {marginPct !== null && (
                    <span className={`rs-overall-badge ${overallTier}`}>{MARGIN_LABEL[overallTier]}</span>
                )}
            </div>

            <div className="rs-margin-block">
                <div className="rs-margin-row">
                    <span className="rs-lbl">
                        Margin Utilization
                        <span className="rs-scope-tag account">ACCOUNT</span>
                    </span>
                    <span className={`rs-val ${marginTier}`}>
                        {marginPct !== null ? `${marginPct.toFixed(1)}%` : "—"}
                    </span>
                </div>
                <div className="rs-bar-track">
                    <div
                        className={`rs-bar-fill ${marginTier}`}
                        style={{ width: `${Math.min(marginPct ?? 0, 100)}%` }}
                    />
                </div>
                {marginInfo && (
                    <div className="rs-margin-sub">
                        ${marginInfo.usedMargin.toLocaleString("en-US", { maximumFractionDigits: 2 })} locked
                        of ${marginInfo.eqUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} equity
                    </div>
                )}
            </div>

            <div className="rs-liq-list">
                {rows.length === 0 ? (
                    <div className="rs-empty">No open positions with a liquidation price to track</div>
                ) : (
                    rows.map((r) => {
                        // Card emphasis (border) = account-level impact (liq-progress
                        // weighted by how much of the account is on the line).
                        // The inline "% away" text stays pure price-distance for info,
                        // but its color now follows progress too — a high-leverage
                        // position sitting at entry shouldn't read as red just because
                        // its raw price-distance number is small.
                        const cardTier = accountTierOf(r.progressPct, r.marginSharePct);
                        const progressTier = progressTierOf(r.progressPct);
                        return (
                            <div key={r.posId} className={`rs-liq-item ${cardTier}`}>
                                <div className="rs-liq-coin">{renderCoinSvg(r.symbol, 22)}</div>
                                <div className="rs-liq-body">
                                    <div className="rs-liq-row1">
                                        <span className="rs-liq-pair">{r.instId.replace("-SWAP", "")}</span>
                                        <span className={`rs-liq-pill ${r.side === "LONG" ? "long" : "short"}`}>
                                            {r.side}
                                        </span>
                                    </div>
                                    <div className="rs-liq-row2">
                                        <span className="rs-liq-sub">
                                            Liq {r.liqPx.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                                            {r.marginSharePct !== null && (
                                                <> · {r.marginSharePct.toFixed(1)}% of equity</>
                                            )}
                                        </span>
                                        <span
                                            className={`rs-liq-dist ${progressTier}`}
                                            title={`${r.progressPct.toFixed(0)}% of the way from entry to liquidation`}
                                        >
                                            {r.distancePct.toFixed(1)}% away
                                        </span>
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

export default AccountRiskSummary;
