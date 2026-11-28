import { useEffect, useMemo, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import { type RootState, type AppDispatch } from "../../store";
import { fetchClosePosition, fetchFundingBalances } from "../../store/slices/WebSocketSlice";
import { setGoal } from "../../store/slices/GoalSlice";
import "../../style/PortfolioOverview.scss";
import PnlCalendar from "../pnl-calendar/PnlCalendar";
import EquityHistoryChart from "../equity-history/EquityHistoryChart";
import { useCountedClosedPositions } from "../../hooks/useIgnoredTrades";

function PortfolioOverview() {
    const dispatch = useDispatch<AppDispatch>();

    const {
        balanceData,
        activePositions,
        status,
        closedHistoryLoading,
        closedHistoryError,
        fundingBalances,
        portfolio,
    } = useSelector((state: RootState) => state.ws);
    // Closed positions minus the ones the user chose to ignore ("abaikan trade ini").
    const closedPositionsHistory = useCountedClosedPositions();
    // OKX Earn holdings (savings/staking) — informational, NOT part of the total above.
    const earnUsd = parseFloat(portfolio?.earnEquityUsd ?? "");

    const { startCapital, targetCapital } = useSelector((state: RootState) => state.goal);

    // Fetch closed-position history once on mount.
    useEffect(() => {
        dispatch(fetchClosePosition());
        dispatch(fetchFundingBalances());

        // Unlike Trading equity (balanceData.eqUsd), which streams live over
        // the STOMP feed and updates instantly, the Funding-wallet balance
        // above was only ever fetched this one time on mount — there's no
        // realtime push for it. That made `combinedValue` below double-count
        // any amount moved between the two OKX buckets: transferring Funding
        // -> Trading updates the live Trading equity immediately (now
        // including the transferred amount) while this stale copy of the
        // Funding balance keeps reporting the pre-transfer amount, so the sum
        // temporarily reflects money that only exists once. Re-poll it on an
        // interval so it reconciles with the real OKX balance on its own
        // instead of staying inflated until the page is hard-refreshed.
        const fundingPoll = setInterval(() => {
            dispatch(fetchFundingBalances());
        }, 30_000);

        return () => clearInterval(fundingPoll);
    }, [dispatch]);

    // Funding-account (wallet) holdings — a SEPARATE OKX bucket from the
    // Trading account balance shown as "Total Portfolio Value" above. Funds
    // parked here are NOT margin and aren't part of any equity/margin
    // calculation elsewhere in the app; shown here only so idle funding
    // balance doesn't look invisible. Only stablecoin (USDT/USDC) rows are
    // summed as an approximate USD figure — other currencies would need a
    // live price conversion this widget doesn't have, so they're
    // deliberately left out rather than shown as a wrong number.
    const fundingStableUsd = useMemo(() => {
        return (fundingBalances || []).reduce((sum: number, b: any) => {
            const ccy = (b?.ccy || "").toUpperCase();
            if (ccy !== "USDT" && ccy !== "USDC") return sum;
            return sum + (parseFloat(b?.bal || "0") || 0);
        }, 0);
    }, [fundingBalances]);

    // ---- Goal tracker (edit form) state ----
    const [isEditingGoal, setIsEditingGoal] = useState(false);
    const [goalStartInput, setGoalStartInput] = useState(String(startCapital));
    const [goalTargetInput, setGoalTargetInput] = useState(String(targetCapital));
    const [goalError, setGoalError] = useState<string | null>(null);

    const openGoalEditor = () => {
        setGoalStartInput(String(startCapital));
        setGoalTargetInput(String(targetCapital));
        setGoalError(null);
        setIsEditingGoal(true);
    };

    const handleSaveGoal = () => {
        const parsedStart = parseFloat(goalStartInput);
        const parsedTarget = parseFloat(goalTargetInput);
        if (!Number.isFinite(parsedStart) || !Number.isFinite(parsedTarget)) {
            setGoalError("Isi modal awal & target dengan angka yang valid.");
            return;
        }
        if (parsedStart < 0) {
            setGoalError("Modal awal tidak boleh negatif.");
            return;
        }
        if (parsedTarget <= parsedStart) {
            setGoalError("Target harus lebih besar dari modal awal.");
            return;
        }
        dispatch(setGoal({ startCapital: parsedStart, targetCapital: parsedTarget }));
        setIsEditingGoal(false);
    };

    if (!balanceData) {
        return (
            <div className="card" style={{ padding: "24px" }}>
                <div className="card-header">
                    <span className="card-title">Portfolio Overview</span>
                    <span
                        className="card-badge live"
                        style={{ background: "rgba(146, 64, 14, 0.5)", color: "#facc15" }}
                    >
                        ● {status}
                    </span>
                </div>
                <p style={{ color: "var(--text3)", fontSize: "13px", marginTop: "10px" }}>
                    Menunggu aliran data dari bursa OKX...
                </p>
            </div>
        );
    }

    // Trading-account equity — used for margin/ROI math below (PNL %, Total
    // ROI), which are trading-performance metrics and should NOT include
    // idle Funding balance (that money isn't deployed, so it can't have
    // generated any of that PnL).
    const totalValue = parseFloat(balanceData.eqUsd || "0");

    // Total capital across BOTH OKX buckets (Trading equity + idle Funding
    // stablecoins) — this is what "Total Portfolio Value" and Goal Progress
    // track, since a goal like "$50 -> $5,000" is about overall net worth,
    // not just what's currently deployed as margin. See fundingStableUsd's
    // own comment for why only USDT/USDC funding rows are counted.
    const combinedValue = totalValue + fundingStableUsd;

    // ---- Goal progress (current portfolio value vs. configurable start/target) ----
    const goalRange = targetCapital - startCapital;
    const goalRawPercent = goalRange > 0 ? ((combinedValue - startCapital) / goalRange) * 100 : 0;
    const goalPercent = Math.min(100, Math.max(0, goalRawPercent));
    const goalMultiplier = startCapital > 0 ? combinedValue / startCapital : 0;
    const goalRemaining = Math.max(targetCapital - combinedValue, 0);
    const goalReached = combinedValue >= targetCapital;

    const GOAL_TIERS = [
        { name: "Bronze", threshold: 0, color: "var(--text3)" },
        { name: "Silver", threshold: 25, color: "var(--blue)" },
        { name: "Gold", threshold: 50, color: "var(--gold)" },
        { name: "Diamond", threshold: 75, color: "var(--purple)" },
        { name: "Legend", threshold: 100, color: "var(--green)" },
    ];
    const currentGoalTier = [...GOAL_TIERS].reverse().find((tier) => goalPercent >= tier.threshold) ?? GOAL_TIERS[0];
    // Unrealized PnL is summed from currently-open positions, not the account
    // field (balanceData.upl), so it reflects the live position set.
    const unrealizedPnL = (activePositions || []).reduce(
        (sum: number, p: any) => sum + (parseFloat(p?.upl) || 0),
        0
    );
    const availableMargin = parseFloat(balanceData.availBal || "0");
    const usedMargin = parseFloat(balanceData.frozenBal || "0");
    const initialMargin = parseFloat(balanceData.imr || "0");

    const netEquityBeforeUpl = totalValue - unrealizedPnL;
    const pnlPercentage = totalValue > 0 ? (unrealizedPnL / netEquityBeforeUpl) * 100 : 0;
    const totalRoi = netEquityBeforeUpl > 0 ? (unrealizedPnL / netEquityBeforeUpl) * 100 : 0;

    // Daily/Weekly/Year PnL sums realizedPnl for positions closed in that
    // window (uTime = last update/close time).
    // LIMITATION: bounded by what's fetched (OKX positions-history caps at
    // 100 rows), so "Year" can undercount if >100 positions closed in the
    // last year.
    const nowMs = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const sumRealizedSince = (sinceMs: number) =>
        (closedPositionsHistory || []).reduce((sum: number, t: any) => {
            const closeTs = parseInt(t?.uTime || t?.cTime || "0", 10);
            if (!closeTs || closeTs < sinceMs) return sum;
            const pnl = parseFloat(t?.realizedPnl || t?.pnl || "0") || 0;
            return sum + pnl;
        }, 0);

    const dailyPnl = sumRealizedSince(nowMs - DAY_MS);
    const weeklyPnl = sumRealizedSince(nowMs - 7 * DAY_MS);
    const yearlyPnl = sumRealizedSince(nowMs - 365 * DAY_MS);

    // ---- Trading Statistics, derived from closed-position history ----
    const totalTrades = closedPositionsHistory.length;

    const winTrades = closedPositionsHistory.filter(t => parseFloat(t.realizedPnl) > 0);
    const lossTrades = closedPositionsHistory.filter(t => parseFloat(t.realizedPnl) <= 0);

    const winRate = totalTrades > 0 ? (winTrades.length / totalTrades) * 100 : 0;
    const lossRate = totalTrades > 0 ? (lossTrades.length / totalTrades) * 100 : 0;

    const totalGrossProfit = winTrades.reduce((sum, t) => sum + parseFloat(t.realizedPnl), 0);
    const totalGrossLoss = Math.abs(lossTrades.reduce((sum, t) => sum + parseFloat(t.realizedPnl), 0));

    const profitFactor = totalGrossLoss > 0
        ? (totalGrossProfit / totalGrossLoss)
        : totalGrossProfit > 0 ? totalGrossProfit : 0;

    const realizedPnLArray = closedPositionsHistory.map(t => parseFloat(t.realizedPnl));
    const bestTrade = realizedPnLArray.length > 0 ? Math.max(...realizedPnLArray) : 0;
    const worstTrade = realizedPnLArray.length > 0 ? Math.min(...realizedPnLArray) : 0;

    const totalRealizedFromApi = realizedPnLArray.reduce((sum, val) => sum + val, 0);
    const totalFeesPaid = Math.abs(closedPositionsHistory.reduce((sum, t) => sum + parseFloat(t.fee || "0"), 0));

    let consecWins = 0;
    let consecLosses = 0;
    let currentWinStreak = 0;
    let currentLossStreak = 0;

    const chronologicalTrades = [...closedPositionsHistory].reverse();

    chronologicalTrades.forEach((trade) => {
        const pnl = parseFloat(trade.realizedPnl);

        if (pnl > 0) {
            currentWinStreak++;
            currentLossStreak = 0;
            if (currentWinStreak > consecWins) consecWins = currentWinStreak;
        } else {
            currentLossStreak++;
            currentWinStreak = 0;
            if (currentLossStreak > consecLosses) consecLosses = currentLossStreak;
        }
    });

    return (
        <>
            <div className="card">
                <div className="card-header">
                    <span className="card-title">Portfolio Overview</span>
                    <span className="card-badge live">● {status}</span>
                </div>

                <div className="port-balance" id="port-bal">
                    ${combinedValue.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                    })}
                </div>
                <div className="port-sub">Total Portfolio Value · Trading + Funding</div>

                {fundingStableUsd > 0 && (
                    <div
                        className="port-funding-note"
                        title="Included above, but sitting in the separate Funding (wallet) bucket — not deployed as margin, so it isn't part of any trading PnL/ROI number on this card."
                    >
                        incl. ${fundingStableUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })} idle in Funding
                        <span className="port-funding-tag">NOT MARGIN</span>
                    </div>
                )}

                {Number.isFinite(earnUsd) && earnUsd > 0 && (
                    <div
                        className="port-funding-note"
                        title="Saldo di OKX Earn (Simple Earn / staking). Ditampilkan terpisah — TIDAK termasuk di total di atas, PnL, atau Equity History."
                    >
                        + ${earnUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} di Earn
                        <span className="port-funding-tag earn">TIDAK DIHITUNG</span>
                    </div>
                )}

                <div className="goal-tracker">
                    <div className="goal-header">
                        <span className="goal-title">🎯 Goal Progress</span>
                        {!isEditingGoal && (
                            <button
                                type="button"
                                className="goal-edit-btn"
                                onClick={openGoalEditor}
                                aria-label="Edit goal"
                            >
                                ✎ Edit
                            </button>
                        )}
                    </div>

                    {isEditingGoal ? (
                        <div className="goal-edit-form">
                            <div className="goal-edit-row">
                                <label htmlFor="goal-start-input">Modal Awal ($)</label>
                                <input
                                    id="goal-start-input"
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={goalStartInput}
                                    onChange={(e) => setGoalStartInput(e.target.value)}
                                />
                            </div>
                            <div className="goal-edit-row">
                                <label htmlFor="goal-target-input">Target ($)</label>
                                <input
                                    id="goal-target-input"
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={goalTargetInput}
                                    onChange={(e) => setGoalTargetInput(e.target.value)}
                                />
                            </div>
                            {goalError && <div className="goal-edit-error">{goalError}</div>}
                            <div className="goal-edit-actions">
                                <button type="button" className="goal-btn save" onClick={handleSaveGoal}>
                                    Simpan
                                </button>
                                <button
                                    type="button"
                                    className="goal-btn cancel"
                                    onClick={() => setIsEditingGoal(false)}
                                >
                                    Batal
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="goal-bar-wrap">
                                <div className="goal-bar-track">
                                    <div
                                        className={`goal-bar-fill${goalReached ? " reached" : ""}`}
                                        style={{ width: `${goalPercent}%`, background: currentGoalTier.color }}
                                    />
                                    {[25, 50, 75].map((mark) => (
                                        <div
                                            key={mark}
                                            className={`goal-milestone${goalPercent >= mark ? " passed" : ""}`}
                                            style={{ left: `${mark}%` }}
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="goal-footer">
                                <span
                                    className="goal-tier-badge"
                                    style={{ color: currentGoalTier.color, borderColor: currentGoalTier.color }}
                                >
                                    {currentGoalTier.name}
                                </span>
                                <span className="goal-multiplier">{goalMultiplier.toFixed(1)}x modal</span>
                                <span className="goal-percent">{goalPercent.toFixed(1)}%</span>
                            </div>
                            <div className="goal-range-sub">
                                <span>
                                    ${startCapital.toLocaleString("en-US")} → $
                                    {targetCapital.toLocaleString("en-US")}
                                </span>
                                <span>
                                    {goalReached
                                        ? "🏆 Target tercapai!"
                                        : `Sisa $${goalRemaining.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                                </span>
                            </div>
                        </>
                    )}
                </div>

                <div className="pnl-row">
                    <div className="pnl-chip">
                        <div className="lbl">Unrealized</div>
                        <div className={`val ${unrealizedPnL >= 0 ? "green" : "red"}`} id="pnl-unrealized">
                            {unrealizedPnL >= 0 ? "+" : ""}$
                            {unrealizedPnL.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                    </div>

                    <div className="pnl-chip">
                        <div className="lbl">Realized (Arsip)</div>
                        <div className={`val ${totalRealizedFromApi >= 0 ? "green" : "red"}`} id="pnl-realized">
                            {totalRealizedFromApi >= 0 ? "+" : ""}$
                            {totalRealizedFromApi.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                    </div>

                    <div className="pnl-chip">
                        <div className="lbl">PNL %</div>
                        <div className={`val ${pnlPercentage >= 0 ? "green" : "red"}`}>
                            {pnlPercentage >= 0 ? "+" : ""}
                            {pnlPercentage.toFixed(2)}%
                        </div>
                    </div>

                    <div className="pnl-chip">
                        <div className="lbl">Daily Pnl</div>
                        <div className={`val ${dailyPnl >= 0 ? "green" : "red"}`} id="pnl-daily">
                            {dailyPnl >= 0 ? "+" : ""}$
                            {dailyPnl.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                    </div>

                    <div className="pnl-chip">
                        <div className="lbl">Weekly</div>
                        <div className={`val ${weeklyPnl >= 0 ? "green" : "red"}`}>
                            {weeklyPnl >= 0 ? "+" : "-"}$
                            {Math.abs(weeklyPnl).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                    </div>

                    <div className="pnl-chip">
                        <div className="lbl">Year</div>
                        <div className={`val ${yearlyPnl >= 0 ? "green" : "red"}`}>
                            {yearlyPnl >= 0 ? "+" : "-"}$
                            {Math.abs(yearlyPnl).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                    </div>
                </div>

                <div className="margin-row">
                    <div className="margin-item">
                        <div className="lbl">Total ROI</div>
                        <div className={`val ${totalRoi >= 0 ? "green" : "red"}`}>
                            {totalRoi >= 0 ? "+" : ""}
                            {totalRoi.toFixed(1)}%
                        </div>
                    </div>
                    <div className="margin-item">
                        <div className="lbl">Initial Margin (IMR)</div>
                        <div className="val blue">
                            $
                            {initialMargin.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                        </div>
                    </div>
                    <div className="margin-item">
                        <div className="lbl">Available Margin</div>
                        <div className="val">
                            $
                            {availableMargin.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                        </div>
                    </div>
                    <div className="margin-item">
                        <div className="lbl">Used Margin</div>
                        <div className="val gold">
                            $
                            {usedMargin.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                        </div>
                    </div>
                </div>

                <EquityHistoryChart />
            </div>

            <PnlCalendar />

            <div className="card">
                <div className="card-header">
                    <span className="card-title">Trading Statistics</span>
                    <span style={{ fontSize: "9px", color: "var(--text3)" }}>
                        {closedHistoryLoading ? "🔄 Updating..." : "Live dari OKX"}
                    </span>
                </div>

                {closedHistoryError ? (
                    <p style={{ color: "var(--red)", fontSize: "13px", padding: "15px 0" }}>
                        ❌ Gagal memuat statistik: {closedHistoryError}
                    </p>
                ) : (
                    <div className="stats-grid">
                        <div className="stat-item">
                            <div className="lbl">Total Trades</div>
                            <div className="val">{totalTrades}</div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Profit Factor</div>
                            <div className="val green">{profitFactor.toFixed(2)}</div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Win Rate</div>
                            <div className="val green">{winRate.toFixed(1)}%</div>
                            <div className="progress-bar">
                                <div className="progress-fill" style={{ width: `${winRate}%`, background: "var(--green)" }} ></div>
                            </div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Loss Rate</div>
                            <div className="val red">{lossRate.toFixed(1)}%</div>
                            <div className="progress-bar">
                                <div className="progress-fill" style={{ width: `${lossRate}%`, background: "var(--red)" }} ></div>
                            </div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Total Realized PnL</div>
                            <div className={`val ${totalRealizedFromApi >= 0 ? "green" : "red"}`}>
                                {totalRealizedFromApi >= 0 ? "+" : ""}${totalRealizedFromApi.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Consec. Wins</div>
                            <div className="val green">{consecWins}</div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Best Trade</div>
                            <div className="val green">
                                +${bestTrade.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Worst Trade</div>
                            <div className="val red">
                                -${Math.abs(worstTrade).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Fees Paid</div>
                            <div className="val" style={{ color: "var(--text2)" }}>
                                ${totalFeesPaid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="stat-item">
                            <div className="lbl">Consec. Loss</div>
                            <div className="val red">{consecLosses}</div>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}

export default PortfolioOverview;
