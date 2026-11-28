import { useEffect, useMemo, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import type { RootState, AppDispatch } from "../../store";
import { fetchPnlHistory } from "../../store/slices/WebSocketSlice";
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Tooltip,
    Filler,
    type ChartOptions,
    type ChartData,
    type ScriptableContext,
    type TooltipItem,
} from "chart.js";
import { Line } from "react-chartjs-2";
import "../../style/EquityHistory.scss";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

/** Selectable lookback windows — maps directly to the backend's `hours` query param. */
const RANGES: { label: string; hours: number }[] = [
    { label: "24H", hours: 24 },
    { label: "7D", hours: 168 },
    { label: "30D", hours: 720 },
    { label: "90D", hours: 2160 },
];
const DEFAULT_RANGE_IDX = 1; // 7D

/**
 * Replaces the old "Equity Curve" sparkline that used to live here — that
 * one plotted CUMULATIVE REALIZED PNL indexed by trade count (from
 * closedPositionsHistory, capped at whatever OKX's positions-history
 * returns), which is a different thing from actual account equity over
 * wall-clock time. This instead reads the backend's periodic pnl_snapshot
 * rows (GET /api/portfolio/pnl-history) — real equity, real timestamps.
 *
 * Deliberately compact: lives inside PortfolioOverview's existing .card
 * (reuses its .sparkline-header/.sparkline-title/.sparkline-value/
 * .sparkline-wrap classes for consistent chrome) rather than being its own
 * boxed widget — this is a straight swap-in for the old sparkline, not a
 * new section.
 */
function EquityHistoryChart() {
    const dispatch = useDispatch<AppDispatch>();
    const { pnlHistory, pnlHistoryLoading, pnlHistoryError } = useSelector((state: RootState) => state.ws);
    const [rangeIdx, setRangeIdx] = useState(DEFAULT_RANGE_IDX);

    useEffect(() => {
        dispatch(fetchPnlHistory(RANGES[rangeIdx].hours));
    }, [dispatch, rangeIdx]);

    const sorted = useMemo(() => {
        return [...(pnlHistory || [])].sort(
            (a, b) => new Date(a.snapshotAt || 0).getTime() - new Date(b.snapshotAt || 0).getTime()
        );
    }, [pnlHistory]);

    const labels = useMemo(
        () =>
            sorted.map((s) =>
                s.snapshotAt
                    ? new Date(s.snapshotAt).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                      })
                    : ""
            ),
        [sorted]
    );

    const equityPoints = useMemo(
        () =>
            sorted.map((s) =>
                typeof s.totalEquityUsd === "number" ? s.totalEquityUsd : parseFloat(String(s.totalEquityUsd ?? 0)) || 0
            ),
        [sorted]
    );

    // First point is the range's baseline, last is the most recent known equity.
    const stats = useMemo(() => {
        if (equityPoints.length === 0) return null;
        const first = equityPoints[0];
        const last = equityPoints[equityPoints.length - 1];
        const changeAbs = last - first;
        const changePct = first !== 0 ? (changeAbs / first) * 100 : 0;
        const highest = Math.max(...equityPoints);
        const lowest = Math.min(...equityPoints);
        return { last, changeAbs, changePct, highest, lowest };
    }, [equityPoints]);

    // Detail popup — same data/range as the compact sparkline, just a bigger
    // chart with visible axes plus a couple of extra stats (Tertinggi/
    // Terendah) that don't fit in the compact card header.
    const [showDetail, setShowDetail] = useState(false);

    const rootStyles = typeof window !== "undefined" ? getComputedStyle(document.documentElement) : null;
    const themeGreen = rootStyles?.getPropertyValue("--green").trim() || "#10b981";
    const themeRed = rootStyles?.getPropertyValue("--red").trim() || "#ef4444";
    const themeBlue = rootStyles?.getPropertyValue("--blue").trim() || "#60a5fa";
    const themeBg2 = rootStyles?.getPropertyValue("--bg2").trim() || "#121520";
    const themeText3 = rootStyles?.getPropertyValue("--text3").trim() || "#505a70";
    const themeBorder = rootStyles?.getPropertyValue("--border").trim() || "#1f2535";

    // Line/fill color follows the direction of the move over the selected
    // range — flat blue only while there isn't enough data yet to tell.
    const trendColor =
        stats && stats.changeAbs > 0 ? themeGreen : stats && stats.changeAbs < 0 ? themeRed : themeBlue;

    const chartData: ChartData<"line"> = {
        labels,
        datasets: [
            {
                data: equityPoints,
                borderColor: trendColor,
                backgroundColor: (ctx: ScriptableContext<"line">) => {
                    const { chart } = ctx;
                    const { ctx: canvasCtx, chartArea } = chart;
                    if (!chartArea) return "transparent";
                    const gradient = canvasCtx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                    gradient.addColorStop(0, `${trendColor}30`);
                    gradient.addColorStop(1, `${trendColor}00`);
                    return gradient;
                },
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 4,
                pointHoverBackgroundColor: themeBg2,
                pointHoverBorderColor: trendColor,
                pointHoverBorderWidth: 2,
                tension: 0.3,
                fill: true,
            },
        ],
    };

    const chartOptions: ChartOptions<"line"> = {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
            legend: { display: false },
            tooltip: {
                mode: "index",
                intersect: false,
                callbacks: {
                    label: (ctx: TooltipItem<"line">) =>
                        `Equity: $${Number(ctx.parsed.y).toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
                },
            },
        },
        scales: {
            x: { display: false },
            y: { display: false },
        },
    };

    // Same dataset, just with axes turned on — used inside the detail popup
    // where there's room for them.
    const detailOptions: ChartOptions<"line"> = {
        ...chartOptions,
        scales: {
            x: {
                display: true,
                grid: { display: false },
                ticks: { color: themeText3, font: { family: "JetBrains Mono", size: 9 }, maxRotation: 0, autoSkipPadding: 20 },
                border: { color: themeBorder },
            },
            y: {
                display: true,
                grid: { color: themeBorder },
                ticks: {
                    color: themeText3,
                    font: { family: "JetBrains Mono", size: 9 },
                    callback: (val) => `$${Number(val).toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                },
                border: { display: false },
            },
        },
    };

    const fmtUsd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

    return (
        <>
            <div className="sparkline-header">
                <span className="sparkline-title">Equity History</span>
                <div className="eh-header-right">
                    <div className="eh-range-tabs-mini">
                        {RANGES.map((r, i) => (
                            <button
                                key={r.label}
                                type="button"
                                className={`eh-range-btn-mini ${i === rangeIdx ? "active" : ""}`}
                                onClick={() => setRangeIdx(i)}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        className="eh-detail-btn"
                        onClick={() => setShowDetail(true)}
                        title="Lihat detail equity history"
                        aria-label="Lihat detail equity history"
                    >
                        ⤢
                    </button>
                </div>
            </div>

            {stats && (
                <div className="eh-mini-summary">
                    <span className="eh-mini-equity">{fmtUsd(stats.last)}</span>
                    <span className={`sparkline-value ${stats.changeAbs >= 0 ? "green" : "red"}`}>
                        {stats.changeAbs >= 0 ? "+" : ""}
                        {fmtUsd(stats.changeAbs)} ({stats.changeAbs >= 0 ? "+" : ""}
                        {stats.changePct.toFixed(2)}%)
                    </span>
                </div>
            )}

            <div
                className="sparkline-wrap eh-clickable"
                onClick={() => setShowDetail(true)}
                role="button"
                tabIndex={0}
                title="Klik untuk lihat detail"
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setShowDetail(true);
                }}
            >
                {pnlHistoryLoading && equityPoints.length === 0 ? (
                    <div className="eh-mini-empty">Loading…</div>
                ) : pnlHistoryError ? (
                    <div className="eh-mini-empty">{pnlHistoryError}</div>
                ) : equityPoints.length < 2 ? (
                    <div className="eh-mini-empty">
                        Belum cukup data untuk {RANGES[rangeIdx].label} — snapshot diambil berkala, coba range lain.
                    </div>
                ) : (
                    <Line data={chartData} options={chartOptions} />
                )}
            </div>

            {showDetail && (
                <div className="eh-detail-backdrop" onClick={() => setShowDetail(false)}>
                    <div className="eh-detail-modal" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            className="eh-detail-close"
                            onClick={() => setShowDetail(false)}
                            aria-label="Tutup"
                        >
                            ✕
                        </button>

                        <div className="eh-detail-header">
                            <span className="eh-detail-title">Equity History — Detail</span>
                            <div className="eh-range-tabs-mini">
                                {RANGES.map((r, i) => (
                                    <button
                                        key={r.label}
                                        type="button"
                                        className={`eh-range-btn-mini ${i === rangeIdx ? "active" : ""}`}
                                        onClick={() => setRangeIdx(i)}
                                    >
                                        {r.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {stats && (
                            <div className="eh-detail-stats">
                                <div className="eh-detail-stat">
                                    <span className="lbl">Equity Sekarang</span>
                                    <span className="val">{fmtUsd(stats.last)}</span>
                                </div>
                                <div className="eh-detail-stat">
                                    <span className="lbl">Perubahan ({RANGES[rangeIdx].label})</span>
                                    <span className={`val ${stats.changeAbs >= 0 ? "green" : "red"}`}>
                                        {stats.changeAbs >= 0 ? "+" : ""}
                                        {fmtUsd(stats.changeAbs)} ({stats.changeAbs >= 0 ? "+" : ""}
                                        {stats.changePct.toFixed(2)}%)
                                    </span>
                                </div>
                                <div className="eh-detail-stat">
                                    <span className="lbl">Tertinggi</span>
                                    <span className="val">{fmtUsd(stats.highest)}</span>
                                </div>
                                <div className="eh-detail-stat">
                                    <span className="lbl">Terendah</span>
                                    <span className="val">{fmtUsd(stats.lowest)}</span>
                                </div>
                            </div>
                        )}

                        <div className="eh-detail-chart-wrap">
                            {pnlHistoryLoading && equityPoints.length === 0 ? (
                                <div className="eh-mini-empty">Loading…</div>
                            ) : pnlHistoryError ? (
                                <div className="eh-mini-empty">{pnlHistoryError}</div>
                            ) : equityPoints.length < 2 ? (
                                <div className="eh-mini-empty">
                                    Belum cukup data untuk {RANGES[rangeIdx].label} — snapshot diambil berkala, coba range lain.
                                </div>
                            ) : (
                                <Line data={chartData} options={detailOptions} />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default EquityHistoryChart;
