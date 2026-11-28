import { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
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
import "../../style/PnlCurve.scss";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

/** Selectable lookback windows, applied to each trade's close time. `days: null` = everything OKX returned. */
const RANGES: { label: string; days: number | null }[] = [
    { label: "7D", days: 7 },
    { label: "30D", days: 30 },
    { label: "90D", days: 90 },
    { label: "ALL", days: null },
];
const DEFAULT_RANGE_IDX = 3; // ALL
const DAY_MS = 24 * 60 * 60 * 1000;

interface Point {
    label: string;
    value: number;
}

const closeTimeOf = (t: { uTime?: string; cTime?: string }) => parseInt(t?.uTime || t?.cTime || "0", 10) || 0;
const pnlOf = (t: { realizedPnl?: string; pnl?: string }) => parseFloat(t?.realizedPnl || t?.pnl || "0") || 0;
const fmtUsd = (v: number) => `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtSigned = (v: number) => `${v >= 0 ? "+" : "-"}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Cumulative REALIZED PnL over the closed positions OKX returned (GET /api/positions/history),
 * one point per closed position in close-time order, starting from 0.
 *
 * This is derived purely from OKX data — it is not account equity over time (OKX has no
 * equity-history endpoint, and nothing is stored on our side). Deposits/withdrawals and
 * unrealized PnL are therefore not part of the curve.
 *
 * Lives inside PortfolioOverview's .card and reuses its .sparkline-* chrome.
 */
function PnlCurveChart() {
    const { closedPositionsHistory, closedHistoryLoading, closedHistoryError } = useSelector((state: RootState) => state.ws);
    const [rangeIdx, setRangeIdx] = useState(DEFAULT_RANGE_IDX);
    const [showDetail, setShowDetail] = useState(false);
    // Fixed when the chart mounts: the range windows below are measured from here.
    const [now] = useState(() => Date.now());

    const { points, trades } = useMemo(() => {
        const days = RANGES[rangeIdx].days;
        const since = days === null ? 0 : now - days * DAY_MS;
        const rows = (Array.isArray(closedPositionsHistory) ? closedPositionsHistory : [])
            .filter((t) => closeTimeOf(t) > 0 && closeTimeOf(t) >= since)
            .sort((a, b) => closeTimeOf(a) - closeTimeOf(b));
        let running = 0;
        const pts: Point[] = [{ label: "Mulai", value: 0 }];
        for (const t of rows) {
            running += pnlOf(t);
            pts.push({
                label: new Date(closeTimeOf(t)).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
                value: running,
            });
        }
        return { points: pts, trades: rows.length };
    }, [closedPositionsHistory, rangeIdx, now]);

    const stats = useMemo(() => {
        if (trades === 0) return null;
        const values = points.map((p) => p.value);
        const last = values[values.length - 1];
        const peak = Math.max(...values);
        let runningPeak = values[0];
        let maxDrawdown = 0;
        for (const v of values) {
            runningPeak = Math.max(runningPeak, v);
            maxDrawdown = Math.max(maxDrawdown, runningPeak - v);
        }
        return { last, peak, maxDrawdown };
    }, [points, trades]);

    const rootStyles = typeof window !== "undefined" ? getComputedStyle(document.documentElement) : null;
    const themeGreen = rootStyles?.getPropertyValue("--green").trim() || "#10b981";
    const themeRed = rootStyles?.getPropertyValue("--red").trim() || "#ef4444";
    const themeBlue = rootStyles?.getPropertyValue("--blue").trim() || "#60a5fa";
    const themeBg2 = rootStyles?.getPropertyValue("--bg2").trim() || "#121520";
    const themeText3 = rootStyles?.getPropertyValue("--text3").trim() || "#505a70";
    const themeBorder = rootStyles?.getPropertyValue("--border").trim() || "#1f2535";

    // Line/fill color follows the sign of the cumulative result; flat blue while there is no trade yet.
    const trendColor = stats && stats.last > 0 ? themeGreen : stats && stats.last < 0 ? themeRed : themeBlue;

    const chartData: ChartData<"line"> = {
        labels: points.map((p) => p.label),
        datasets: [
            {
                data: points.map((p) => p.value),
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
                tension: 0.25,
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
                    label: (ctx: TooltipItem<"line">) => `Kumulatif: ${fmtSigned(Number(ctx.parsed.y))}`,
                },
            },
        },
        scales: {
            x: { display: false },
            y: { display: false },
        },
    };

    // Same dataset with axes turned on, for the detail popup.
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

    const emptyText = closedHistoryLoading && trades === 0
        ? "Loading…"
        : closedHistoryError
            ? closedHistoryError
            : trades === 0
                ? `Belum ada posisi tertutup di ${RANGES[rangeIdx].label === "ALL" ? "riwayat OKX" : `${RANGES[rangeIdx].label} terakhir`}.`
                : null;

    const rangeTabs = (
        <div className="eh-range-tabs-mini">
            {RANGES.map((r, i) => (
                <button
                    key={r.label}
                    type="button"
                    className={`eh-range-btn-mini ${i === rangeIdx ? "active" : ""}`}
                    aria-pressed={i === rangeIdx}
                    onClick={() => setRangeIdx(i)}
                >
                    {r.label}
                </button>
            ))}
        </div>
    );

    return (
        <>
            <div className="sparkline-header">
                <span className="sparkline-title" title="Total realized PnL dari posisi yang sudah ditutup (data OKX), bukan equity akun">Realized PnL Curve</span>
                <div className="eh-header-right">
                    {rangeTabs}
                    <button
                        type="button"
                        className="eh-detail-btn"
                        onClick={() => setShowDetail(true)}
                        title="Lihat detail kurva PnL"
                        aria-label="Lihat detail kurva PnL"
                    >
                        ⤢
                    </button>
                </div>
            </div>

            {stats && (
                <div className="eh-mini-summary">
                    <span className="eh-mini-equity">{trades} trade</span>
                    <span className={`sparkline-value ${stats.last >= 0 ? "green" : "red"}`}>
                        {fmtSigned(stats.last)}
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
                {emptyText ? <div className="eh-mini-empty">{emptyText}</div> : <Line data={chartData} options={chartOptions} />}
            </div>

            {showDetail && (
                <div className="eh-detail-backdrop" onClick={() => setShowDetail(false)}>
                    <div className="eh-detail-modal" role="dialog" aria-label="Detail kurva realized PnL" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            className="eh-detail-close"
                            onClick={() => setShowDetail(false)}
                            aria-label="Tutup"
                        >
                            ✕
                        </button>

                        <div className="eh-detail-header">
                            <span className="eh-detail-title">Realized PnL Curve — Detail</span>
                            {rangeTabs}
                        </div>

                        {stats && (
                            <div className="eh-detail-stats">
                                <div className="eh-detail-stat">
                                    <span className="lbl">PnL Kumulatif ({RANGES[rangeIdx].label})</span>
                                    <span className={`val ${stats.last >= 0 ? "green" : "red"}`}>{fmtSigned(stats.last)}</span>
                                </div>
                                <div className="eh-detail-stat">
                                    <span className="lbl">Jumlah trade</span>
                                    <span className="val">{trades}</span>
                                </div>
                                <div className="eh-detail-stat">
                                    <span className="lbl">Puncak</span>
                                    <span className="val">{fmtUsd(stats.peak)}</span>
                                </div>
                                <div className="eh-detail-stat">
                                    <span className="lbl">Max drawdown</span>
                                    <span className="val red">{stats.maxDrawdown > 0 ? `-${fmtUsd(stats.maxDrawdown)}` : fmtUsd(0)}</span>
                                </div>
                            </div>
                        )}

                        <div className="eh-detail-chart-wrap">
                            {emptyText ? <div className="eh-mini-empty">{emptyText}</div> : <Line data={chartData} options={detailOptions} />}
                        </div>
                        <p className="eh-detail-note">
                            Dihitung dari posisi tertutup yang dikembalikan OKX (maks. ±100 terakhir). Bukan equity akun:
                            deposit, withdraw, dan unrealized PnL tidak ikut.
                        </p>
                    </div>
                </div>
            )}
        </>
    );
}

export default PnlCurveChart;
