import { useState } from "react";
import {
    Chart as ChartJS,
    BarElement,
    CategoryScale,
    Filler,
    LinearScale,
    LineElement,
    PointElement,
    Tooltip,
    type ChartData,
    type ChartOptions,
    type ScriptableContext,
} from "chart.js";
import { Bar, Line } from "react-chartjs-2";
import type { JournalStats, StatsBucket } from "../../services/journalTypes";
import { useChartTheme, type ChartTheme } from "./chartTheme";
import { fmtDuration, fmtNum, fmtPct, fmtR, fmtUsd, pnlClass } from "./journalFormat";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Filler);

interface Props {
    stats: JournalStats | null;
    loading: boolean;
}

/**
 * Chart color rules (see dataviz guidance):
 *  - Equity curve is a single series -> brand accent (--purple), no legend.
 *  - PnL bars encode polarity: green above / red below a zero baseline. Green vs
 *    red alone is weak for colour-blind readers, so polarity is ALSO carried by
 *    bar direction from the baseline and by the signed value in every tooltip
 *    and table cell.
 */
// Chart palette per theme lives in chartTheme.ts (shared with the Overall popup).

const FONT = { family: "JetBrains Mono", size: 10 };

function axes(c: ChartTheme, yFormat: (v: number) => string) {
    return {
        x: {
            grid: { display: false },
            ticks: { color: c.text3, font: FONT, maxRotation: 0, autoSkipPadding: 16 },
            border: { color: c.border },
        },
        y: {
            grid: { color: c.border },
            ticks: { color: c.text3, font: FONT, callback: (v: string | number) => yFormat(Number(v)) },
            border: { display: false },
        },
    };
}

const compactUsd = (v: number) => {
    const abs = Math.abs(v);
    const s = abs >= 1000 ? `${(abs / 1000).toFixed(1)}k` : abs.toFixed(abs < 10 ? 2 : 0);
    return `${v < 0 ? "-" : ""}$${s}`;
};

function KpiTile({ label, value, sub, tone, dual }: { label: string; value: string; sub?: string; tone?: string; dual?: boolean }) {
    return (
        <div className="j-kpi">
            <div className="j-kpi-label">{label}</div>
            <div className={`j-kpi-value ${tone ?? ""} ${dual ? "dual" : ""}`} title={value}>{value}</div>
            {sub && <div className="j-kpi-sub">{sub}</div>}
        </div>
    );
}

function PnlBarChart({ labels, values, c, tooltipTitle, extra }: {
    labels: string[];
    values: number[];
    c: ChartTheme;
    tooltipTitle?: (i: number) => string;
    extra?: (i: number) => string;
}) {
    const data: ChartData<"bar"> = {
        labels,
        datasets: [{
            data: values,
            backgroundColor: values.map((v) => (v >= 0 ? c.green : c.red)),
            borderRadius: 4,
            borderSkipped: "start",
            maxBarThickness: 28,
            categoryPercentage: 0.8,
            barPercentage: 0.9,
        }],
    };
    const options: ChartOptions<"bar"> = {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 250 },
        plugins: {
            legend: { display: false },
            tooltip: {
                displayColors: false,
                callbacks: {
                    title: (items) => (tooltipTitle ? tooltipTitle(items[0].dataIndex) : String(items[0].label)),
                    label: (item) => {
                        const lines = [`Net PnL: ${fmtUsd(Number(item.parsed.y), { sign: true })}`];
                        if (extra) lines.push(extra(item.dataIndex));
                        return lines;
                    },
                },
            },
        },
        scales: axes(c, compactUsd),
    };
    return <Bar key={c.theme} data={data} options={options} />;
}

function BreakdownTable({ title, rows, emptyHint }: { title: string; rows: StatsBucket[]; emptyHint: string }) {
    const maxAbs = Math.max(1e-9, ...rows.map((r) => Math.abs(r.netPnl)));
    return (
        <div className="card j-card">
            <div className="card-header"><span className="card-title">{title}</span></div>
            {rows.length === 0 ? (
                <div className="j-muted">{emptyHint}</div>
            ) : (
                <table className="j-mini-table">
                    <thead>
                        <tr><th>Grup</th><th className="right">Trade</th><th className="right">Win%</th><th className="right">Net PnL</th><th className="j-bar-col" aria-hidden="true"></th></tr>
                    </thead>
                    <tbody>
                        {rows.map((r) => (
                            <tr key={r.key}>
                                <td className="j-bucket-key" title={r.key}>{r.key}</td>
                                <td className="right">{r.trades}</td>
                                <td className="right">{fmtNum(r.winRate, 0)}%</td>
                                <td className={`right ${pnlClass(r.netPnl)}`}>{fmtUsd(r.netPnl, { sign: true })}</td>
                                <td className="j-bar-col" aria-hidden="true">
                                    <div className="j-inline-bar">
                                        <span className={r.netPnl >= 0 ? "pos" : "neg"}
                                              style={{
                                                  width: `${(Math.abs(r.netPnl) / maxAbs) * 50}%`,
                                                  [r.netPnl >= 0 ? "left" : "right"]: "50%",
                                              }} />
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}

function JournalStatsView({ stats, loading }: Props) {
    const c = useChartTheme();
    const [timeGroup, setTimeGroup] = useState<"dow" | "hour">("dow");

    if (!stats) {
        return <div className="j-empty">{loading ? "Memuat statistik…" : "Statistik belum tersedia."}</div>;
    }

    const s = stats.summary;
    const hasClosed = s.totalTrades > 0;

    const equityData: ChartData<"line"> = {
        labels: stats.equityCurve.map((p) =>
            new Date(p.time).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })),
        datasets: [{
            data: stats.equityCurve.map((p) => p.cumulative),
            borderColor: c.purple,
            borderWidth: 2,
            pointRadius: stats.equityCurve.length > 40 ? 0 : 3,
            pointHoverRadius: 5,
            pointBackgroundColor: c.purple,
            pointBorderColor: c.bg1,
            pointBorderWidth: 2,
            tension: 0.25,
            fill: "origin",
            backgroundColor: (ctx: ScriptableContext<"line">) => {
                const { chart } = ctx;
                if (!chart.chartArea) return "transparent";
                const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
                g.addColorStop(0, `${c.purple}33`);
                g.addColorStop(1, `${c.purple}00`);
                return g;
            },
        }],
    };
    const equityOptions: ChartOptions<"line"> = {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 250 },
        interaction: { mode: "index", intersect: false },
        plugins: {
            legend: { display: false },
            tooltip: {
                displayColors: false,
                callbacks: {
                    title: (items) => {
                        const p = stats.equityCurve[items[0].dataIndex];
                        return `${new Date(p.time).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · ${p.symbol}`;
                    },
                    label: (item) => {
                        const p = stats.equityCurve[item.dataIndex];
                        return [
                            `Kumulatif: ${fmtUsd(p.cumulative, { sign: true })}`,
                            `Trade ini: ${fmtUsd(p.pnl, { sign: true })}`,
                            `Drawdown: ${fmtUsd(-p.drawdown)}`,
                        ];
                    },
                },
            },
        },
        scales: axes(c, compactUsd),
    };

    const timeBuckets = timeGroup === "dow" ? stats.byDayOfWeek : stats.byHour;

    return (
        <div className="j-stats">
            <div className="j-kpi-grid">
                <KpiTile label="Net PnL" value={fmtUsd(s.netPnl, { sign: true })} tone={pnlClass(s.netPnl)}
                         sub={`Fee ${fmtUsd(s.totalFees)}`} />
                <KpiTile label="Win rate" value={`${fmtNum(s.winRate, 1)}%`}
                         sub={`${s.wins}W · ${s.losses}L${s.breakeven ? ` · ${s.breakeven}BE` : ""}`} />
                <KpiTile label="Profit factor" value={s.profitFactor !== null ? fmtNum(s.profitFactor) : hasClosed ? "∞" : "—"}
                         tone={s.profitFactor !== null ? (s.profitFactor >= 1 ? "pos" : "neg") : ""}
                         sub="Gross profit ÷ gross loss" />
                <KpiTile label="Expectancy" value={fmtUsd(s.expectancy, { sign: true })} tone={pnlClass(s.expectancy)}
                         sub="Rata-rata per trade" />
                <KpiTile dual label="Avg win / loss" value={`${fmtUsd(s.avgWin)} / ${fmtUsd(s.avgLoss)}`}
                         sub={s.payoffRatio !== null ? `Payoff ${fmtNum(s.payoffRatio)}` : undefined} />
                <KpiTile label="Max drawdown" value={fmtUsd(s.maxDrawdown ? -s.maxDrawdown : 0)} tone={s.maxDrawdown ? "neg" : ""}
                         sub="Dari puncak kumulatif" />
                <KpiTile label="Avg R" value={fmtR(s.avgRMultiple)} tone={pnlClass(s.avgRMultiple)}
                         sub={`${s.tradesWithStopLoss}/${s.totalTrades} trade pakai SL`} />
                <KpiTile dual label="Largest win / loss" value={`${fmtUsd(s.largestWin)} / ${fmtUsd(s.largestLoss)}`} />
                <KpiTile label="Streak" value={s.currentStreak === 0 ? "—" : `${Math.abs(s.currentStreak)}${s.currentStreak > 0 ? "W" : "L"}`}
                         tone={s.currentStreak > 0 ? "pos" : s.currentStreak < 0 ? "neg" : ""}
                         sub={`Max ${s.maxConsecutiveWins}W · ${s.maxConsecutiveLosses}L`} />
                <KpiTile label="Trades" value={String(s.totalTrades)}
                         sub={`${s.openTrades} open · avg hold ${fmtDuration(s.avgHoldingMinutes)}`} />
            </div>

            {!hasClosed ? (
                <div className="j-empty">Belum ada trade CLOSED di periode ini — statistik muncul setelah ada trade yang ditutup.</div>
            ) : (
                <>
                    <div className="j-chart-grid">
                        <div className="card j-card wide">
                            <div className="card-header">
                                <span className="card-title">Equity curve (PnL kumulatif)</span>
                                <span className={`j-card-value ${pnlClass(s.netPnl)}`}>{fmtUsd(s.netPnl, { sign: true })}</span>
                            </div>
                            <div className="j-chart tall"><Line key={c.theme} data={equityData} options={equityOptions} /></div>
                        </div>

                        <div className="card j-card">
                            <div className="card-header"><span className="card-title">PnL harian</span></div>
                            <div className="j-chart">
                                <PnlBarChart c={c}
                                             labels={stats.daily.map((d) => d.date.slice(5))}
                                             values={stats.daily.map((d) => d.pnl)}
                                             tooltipTitle={(i) => stats.daily[i].date}
                                             extra={(i) => `${stats.daily[i].trades} trade · ${stats.daily[i].wins} win`} />
                            </div>
                        </div>

                        <div className="card j-card">
                            <div className="card-header">
                                <span className="card-title">{timeGroup === "dow" ? "PnL per hari" : "PnL per jam entry"}</span>
                                <div className="j-seg">
                                    <button type="button" className={timeGroup === "dow" ? "active" : ""} onClick={() => setTimeGroup("dow")}>Hari</button>
                                    <button type="button" className={timeGroup === "hour" ? "active" : ""} onClick={() => setTimeGroup("hour")}>Jam</button>
                                </div>
                            </div>
                            <div className="j-chart">
                                <PnlBarChart c={c}
                                             labels={timeBuckets.map((b) => b.key)}
                                             values={timeBuckets.map((b) => b.netPnl)}
                                             tooltipTitle={(i) => (timeGroup === "hour" ? `${timeBuckets[i].key}:00` : timeBuckets[i].key)}
                                             extra={(i) => `${timeBuckets[i].trades} trade · win ${fmtPct(timeBuckets[i].winRate)}`} />
                            </div>
                        </div>
                    </div>

                    <div className="j-breakdown-grid">
                        <BreakdownTable title="Per pair" rows={stats.bySymbol} emptyHint="—" />
                        <BreakdownTable title="Per setup" rows={stats.bySetup} emptyHint="Isi field setup saat mencatat trade." />
                        <BreakdownTable title="Per tag" rows={stats.byTag} emptyHint="Tambahkan tag (mis. fomo, a+setup) untuk melihat pola." />
                        <BreakdownTable title="Long vs Short" rows={stats.bySide} emptyHint="—" />
                        <BreakdownTable title="Per emosi" rows={stats.byEmotion} emptyHint="Isi emosi saat entry." />
                        <BreakdownTable title="Dengan vs tanpa checklist"
                                        rows={(stats.byChecklist ?? []).map((b) => ({ ...b, key: b.key === "WITH_CHECKLIST" ? "Dengan checklist" : "Tanpa checklist" }))}
                                        emptyHint="Order dari tab Trade otomatis tercatat dengan checklist." />
                    </div>
                </>
            )}
        </div>
    );
}

export default JournalStatsView;
