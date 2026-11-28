import { useMemo } from "react";
import {
    Chart as ChartJS,
    CategoryScale,
    Filler,
    LinearScale,
    LineElement,
    PointElement,
    Tooltip,
    type ChartData,
    type ChartOptions,
} from "chart.js";
import { Line } from "react-chartjs-2";
import type { OverallStats, OverallWalletStats, StatsBucket } from "../../services/journalTypes";
import { useChartTheme } from "../journal/chartTheme";
import { fmtNum, fmtPct, fmtUsd, pnlClass } from "../journal/journalFormat";
import TradeQualityVenn from "./TradeQualityVenn";
import { walletColor, walletInitials } from "./walletColors";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

interface Props {
    stats: OverallStats;
    onOpenWalletJournal: (walletIndex: number) => void;
}

const FONT = { family: "JetBrains Mono", size: 10 };
const MAX_PAIRS = 5;

const shortDate = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
    return (
        <div className="ov-kpi">
            <div className="ov-kpi-label">{label}</div>
            <div className={`ov-kpi-value ${tone ?? ""}`} title={value}>{value}</div>
            {sub && <div className="ov-kpi-sub">{sub}</div>}
        </div>
    );
}

function EquityChart({ stats }: { stats: OverallStats }) {
    const c = useChartTheme();
    const points = stats.equityCurve;
    const data: ChartData<"line"> = {
        labels: ["Start", ...points.map((p) => shortDate(p.time))],
        datasets: [{
            data: [0, ...points.map((p) => p.cumulative)],
            borderColor: c.purple,
            backgroundColor: `${c.purple}22`,
            fill: true,
            tension: 0.2,
            pointRadius: points.length > 40 ? 0 : 2,
            pointHoverRadius: 4,
            borderWidth: 2,
        }],
    };
    const options: ChartOptions<"line"> = {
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
                        const i = items[0].dataIndex - 1;
                        return i < 0 ? "Awal periode" : `${points[i].symbol} · ${shortDate(points[i].time)}`;
                    },
                    label: (item) => {
                        const i = item.dataIndex - 1;
                        const lines = [`Kumulatif: ${fmtUsd(Number(item.parsed.y), { sign: true })}`];
                        if (i >= 0) lines.push(`Trade: ${fmtUsd(points[i].pnl, { sign: true })}`);
                        return lines;
                    },
                },
            },
        },
        scales: {
            x: { grid: { display: false }, ticks: { color: c.text3, font: FONT, maxRotation: 0, autoSkipPadding: 24 }, border: { color: c.border } },
            y: { grid: { color: c.border }, ticks: { color: c.text3, font: FONT, callback: (v) => fmtUsd(Number(v), { digits: 0 }) }, border: { display: false } },
        },
    };
    return <Line data={data} options={options} />;
}

/** Diverging bar per wallet: losses grow left of the axis, profits right. */
function WalletContribution({ wallets, total }: { wallets: OverallWalletStats[]; total: number }) {
    const rows = wallets.filter((w) => w.included && w.summary);
    const maxAbs = Math.max(1, ...rows.map((w) => Math.abs(w.summary!.netPnl)));
    const top = [...rows].sort((a, b) => b.summary!.netPnl - a.summary!.netPnl)[0];
    const losers = rows.filter((w) => w.summary!.netPnl < 0);
    const topShare = top && total > 0 && top.summary!.netPnl > 0 ? (top.summary!.netPnl / total) * 100 : null;

    return (
        <div className="ov-card">
            <div className="ov-card-head"><h3>Kontribusi per wallet</h3><span>Net PnL</span></div>
            {rows.length === 0 ? <div className="ov-empty-sm">Tidak ada wallet yang dihitung.</div> : (
                <div className="ov-contrib">
                    {rows.map((w) => {
                        const v = w.summary!.netPnl;
                        const pct = (Math.abs(v) / maxAbs) * 100;
                        return (
                            <div key={w.index} className="ov-contrib-row">
                                <span className="ov-wallet-name">
                                    <span className="ov-dot" style={{ background: walletColor(w.index).fg }} />
                                    <span className="ov-ellipsis">{w.label}</span>
                                </span>
                                <span className="ov-contrib-bar">
                                    <span className="neg-side">{v < 0 && <span className="bar neg" style={{ width: `${pct}%` }} />}</span>
                                    <span className="pos-side">
                                        {v > 0 && <span className="bar pos" style={{ width: `${pct * 0.75}%` }} />}
                                        <b className={pnlClass(v)}>{fmtUsd(v, { sign: true })}</b>
                                    </span>
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}
            {(topShare !== null || losers.length > 0) && (
                <p className="ov-insight">
                    {topShare !== null && <>{top!.label} menyumbang <b>{fmtNum(topShare, 0)}%</b> dari net PnL. </>}
                    {losers.length > 0 && <>Minus: {losers.map((w) => w.label).join(", ")}.</>}
                </p>
            )}
        </div>
    );
}

function SideSplit({ bySide }: { bySide: StatsBucket[] }) {
    const sides = (["LONG", "SHORT"] as const).map((k) => bySide.find((b) => b.key === k) ?? null);
    return (
        <div className="ov-card">
            <div className="ov-card-head"><h3>Long vs Short</h3><span>win / loss per arah</span></div>
            {sides.map((b, i) => {
                const key = i === 0 ? "LONG" : "SHORT";
                const trades = b?.trades ?? 0;
                const winPct = trades > 0 ? ((b!.wins / trades) * 100) : 0;
                const lossPct = trades > 0 ? ((b!.losses / trades) * 100) : 0;
                return (
                    <div key={key} className="ov-side">
                        <div className="ov-side-head">
                            <span className={`ov-side-label ${key.toLowerCase()}`}>{key === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>
                            <span className="ov-muted">{trades} trade</span>
                            <b className={`ov-push ${pnlClass(b?.netPnl)}`}>{b ? fmtUsd(b.netPnl, { sign: true }) : "—"}</b>
                        </div>
                        <div className="ov-split" aria-hidden="true">
                            <span className="win" style={{ width: `${winPct}%` }} />
                            <span className="loss" style={{ width: `${lossPct}%` }} />
                        </div>
                        <div className="ov-side-foot">
                            <span>{b?.wins ?? 0} win</span>
                            <span className="ov-push">{b?.losses ?? 0} loss</span>
                            <b>{b ? fmtPct(b.winRate) : "—"}</b>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function PairList({ bySymbol }: { bySymbol: StatsBucket[] }) {
    const rows = useMemo(() => {
        const byPnl = (a: StatsBucket, b: StatsBucket) => b.netPnl - a.netPnl;
        if (bySymbol.length <= MAX_PAIRS + 1) return [...bySymbol].sort(byPnl);
        // Keep the most-traded pairs visible (a big losing pair must never hide in "Lainnya").
        const byTrades = [...bySymbol].sort((a, b) => b.trades - a.trades || Math.abs(b.netPnl) - Math.abs(a.netPnl));
        const head = byTrades.slice(0, MAX_PAIRS).sort(byPnl);
        const rest = byTrades.slice(MAX_PAIRS);
        return [...head, {
            key: `Lainnya (${rest.length})`,
            trades: rest.reduce((s, b) => s + b.trades, 0),
            wins: rest.reduce((s, b) => s + b.wins, 0),
            losses: rest.reduce((s, b) => s + b.losses, 0),
            winRate: 0,
            netPnl: rest.reduce((s, b) => s + b.netPnl, 0),
            avgPnl: 0,
        }];
    }, [bySymbol]);
    const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.netPnl)));
    return (
        <div className="ov-card">
            <div className="ov-card-head"><h3>Per pair</h3><span>net PnL · jumlah trade</span></div>
            {rows.length === 0 && <div className="ov-empty-sm">Belum ada trade.</div>}
            {rows.map((r) => (
                <div key={r.key} className="ov-pair">
                    <div className="ov-pair-head">
                        <b>{r.key}</b>
                        <span className="ov-muted">{r.trades}×</span>
                        <b className={`ov-push ${pnlClass(r.netPnl)}`}>{fmtUsd(r.netPnl, { sign: true })}</b>
                    </div>
                    <div className="ov-track"><span className={r.netPnl < 0 ? "neg" : "pos"}
                                                    style={{ width: `${Math.max(3, (Math.abs(r.netPnl) / maxAbs) * 100)}%` }} /></div>
                </div>
            ))}
        </div>
    );
}

function WalletTable({ stats, onOpen }: { stats: OverallStats; onOpen: (i: number) => void }) {
    const s = stats.summary;
    return (
        <div className="ov-card flush">
            <div className="ov-card-head padded"><h3>Perbandingan wallet</h3><span>klik baris untuk buka Journal wallet itu</span></div>
            <div className="ov-table-wrap">
                <table className="ov-table">
                    <thead>
                        <tr>
                            <th>Wallet</th>
                            <th className="right">Trade</th>
                            <th className="ov-rate-col">Win rate</th>
                            <th className="right">Net PnL</th>
                            <th className="right">Profit factor</th>
                            <th className="right">Best</th>
                            <th className="right">Worst</th>
                        </tr>
                    </thead>
                    <tbody>
                        {stats.wallets.map((w) => {
                            const ws = w.summary;
                            const color = walletColor(w.index);
                            return (
                                <tr key={w.index} className={w.included ? "" : "excluded"}>
                                    <td>
                                        <button type="button" className="ov-row-link" onClick={() => onOpen(w.index)}
                                                title={`Buka Journal ${w.label}`}>
                                            <span className="ov-avatar" style={{ background: color.bg, color: color.fg }}>{walletInitials(w.label)}</span>
                                            {w.label}
                                            {w.simulated && <span className="ov-tag">DEMO</span>}
                                            {!w.simulated && !w.included && !w.note && <span className="ov-tag">tidak dihitung</span>}
                                        </button>
                                    </td>
                                    {ws ? (
                                        <>
                                            <td className="right">{ws.totalTrades}</td>
                                            <td>
                                                <span className="ov-rate">
                                                    <span className="ov-track"><span className={ws.winRate >= 50 ? "pos" : "neg"} style={{ width: `${ws.winRate}%` }} /></span>
                                                    <span>{ws.totalTrades ? fmtPct(ws.winRate) : "—"}</span>
                                                </span>
                                            </td>
                                            <td className={`right strong ${pnlClass(ws.netPnl)}`}>{fmtUsd(ws.netPnl, { sign: true })}</td>
                                            <td className="right">{ws.profitFactor === null ? "—" : fmtNum(ws.profitFactor)}</td>
                                            <td className="right pos">{fmtUsd(ws.largestWin, { sign: true })}</td>
                                            <td className="right neg">{fmtUsd(ws.largestLoss, { sign: true })}</td>
                                        </>
                                    ) : (
                                        <td colSpan={6} className="ov-muted">{w.note}</td>
                                    )}
                                </tr>
                            );
                        })}
                        <tr className="total">
                            <td>Total dihitung</td>
                            <td className="right">{s.totalTrades}</td>
                            <td className="right">{s.totalTrades ? fmtPct(s.winRate) : "—"}</td>
                            <td className={`right ${pnlClass(s.netPnl)}`}>{fmtUsd(s.netPnl, { sign: true })}</td>
                            <td className="right">{s.profitFactor === null ? "—" : fmtNum(s.profitFactor)}</td>
                            <td className="right pos">{fmtUsd(s.largestWin, { sign: true })}</td>
                            <td className="right neg">{fmtUsd(s.largestLoss, { sign: true })}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function OverallSummary({ stats, onOpenWalletJournal }: Props) {
    const s = stats.summary;
    const included = stats.wallets.filter((w) => w.included).length;

    if (s.totalTrades === 0) {
        return (
            <div className="ov-body">
                <div className="ov-empty">
                    <div className="ov-empty-title">Belum ada trade closed di periode ini</div>
                    <p>Statistik gabungan membaca Trade Journal tiap wallet. Klik <b>Import OKX</b> di halaman Journal
                        masing-masing wallet, atau pilih periode yang lebih panjang.</p>
                </div>
                <WalletTable stats={stats} onOpen={onOpenWalletJournal} />
            </div>
        );
    }

    return (
        <div className="ov-body">
            <div className="ov-kpis">
                <Kpi label="Net PnL" value={fmtUsd(s.netPnl, { sign: true })} tone={pnlClass(s.netPnl)}
                     sub={`fee ${fmtUsd(s.totalFees)} sudah dipotong`} />
                <Kpi label="Win rate" value={fmtPct(s.winRate)} sub={`${s.wins} win · ${s.losses} loss`} />
                <Kpi label="Profit factor" value={s.profitFactor === null ? "∞" : fmtNum(s.profitFactor)}
                     sub={`gross ${fmtUsd(s.grossProfit, { digits: 0 })} / ${fmtUsd(s.grossLoss, { digits: 0 })}`} />
                <Kpi label="Expectancy" value={fmtUsd(s.expectancy, { sign: true })} tone={pnlClass(s.expectancy)} sub="rata-rata per trade" />
                <Kpi label="Max drawdown" value={fmtUsd(-Math.abs(s.maxDrawdown))} tone={s.maxDrawdown > 0 ? "neg" : ""}
                     sub="dari puncak equity gabungan" />
                <Kpi label="Total trade" value={String(s.totalTrades)}
                     sub={`${included} wallet · ${stats.bySymbol.length} pair`} />
            </div>

            <div className="ov-row two">
                <div className="ov-card">
                    <div className="ov-card-head">
                        <h3>Equity curve gabungan</h3><span>PnL kumulatif semua wallet</span>
                        <b className={`ov-push ${pnlClass(s.netPnl)}`}>{fmtUsd(s.netPnl, { sign: true })}</b>
                    </div>
                    <div className="ov-chart"><EquityChart stats={stats} /></div>
                </div>
                <WalletContribution wallets={stats.wallets} total={s.netPnl} />
            </div>

            <div className="ov-row three">
                <div className="ov-card">
                    <div className="ov-card-head"><h3>Kualitas trade</h3><span>{stats.venn.total} trade · diagram Venn</span></div>
                    <TradeQualityVenn venn={stats.venn} />
                </div>
                <SideSplit bySide={stats.bySide} />
                <PairList bySymbol={stats.bySymbol} />
            </div>

            <WalletTable stats={stats} onOpen={onOpenWalletJournal} />
        </div>
    );
}

export default OverallSummary;
