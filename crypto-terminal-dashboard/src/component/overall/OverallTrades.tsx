import { Fragment, useMemo, useState } from "react";
import type { OverallTrade, TradeSide } from "../../services/journalTypes";
import { fmtDateTime, fmtDuration, fmtNum, fmtPrice, fmtR, fmtUsd, pnlClass } from "../journal/journalFormat";
import { walletColor } from "./walletColors";

interface Props {
    trades: OverallTrade[];
    onOpenWalletJournal: (walletIndex: number) => void;
}

const PAGE = 25;
type Result = "" | "WIN" | "LOSS";

/** Spreadsheet formula injection guard (OWASP "CSV Injection"): cells starting with = + - @ tab/CR are prefixed. */
function csvCell(v: unknown): string {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv(rows: OverallTrade[]) {
    const header = ["wallet", "symbol", "side", "opened_at", "closed_at", "entry", "exit", "size", "leverage",
        "stop_loss", "take_profit", "fees", "net_pnl", "r_multiple", "setup", "tags", "source"];
    const lines = rows.map(({ walletLabel, trade: t }) => [
        walletLabel, t.symbol, t.side, t.openedAt, t.closedAt, t.entryPrice, t.exitPrice, t.size, t.leverage,
        t.stopLoss, t.takeProfit, t.fees, t.realizedPnl, t.rMultiple, t.setup, t.tags.join("|"), t.source,
    ].map(csvCell).join(","));
    // Notes are intentionally left out: free text the user may not want in a file that gets shared.
    const blob = new Blob([[header.join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `overall-trades-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function OverallTrades({ trades, onOpenWalletJournal }: Props) {
    const [pair, setPair] = useState("");
    const [side, setSide] = useState<TradeSide | "">("");
    const [result, setResult] = useState<Result>("");
    const [search, setSearch] = useState("");
    const [limit, setLimit] = useState(PAGE);
    const [expanded, setExpanded] = useState<string | null>(null);

    const pairs = useMemo(() => Array.from(new Set(trades.map((t) => t.trade.symbol))).sort(), [trades]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return trades.filter(({ trade: t }) => {
            if (pair && t.symbol !== pair) return false;
            if (side && t.side !== side) return false;
            if (result === "WIN" && !((t.realizedPnl ?? 0) > 0)) return false;
            if (result === "LOSS" && !((t.realizedPnl ?? 0) < 0)) return false;
            if (q && !(t.setup ?? "").toLowerCase().includes(q) && !t.tags.some((g) => g.includes(q))) return false;
            return true;
        });
    }, [trades, pair, side, result, search]);

    const totals = useMemo(() => {
        const net = filtered.reduce((s, x) => s + (x.trade.realizedPnl ?? 0), 0);
        const wins = filtered.filter((x) => (x.trade.realizedPnl ?? 0) > 0).length;
        const rs = filtered.map((x) => x.trade.rMultiple).filter((r): r is number => r !== null);
        return {
            net,
            winRate: filtered.length ? (wins / filtered.length) * 100 : null,
            avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
        };
    }, [filtered]);

    const visible = filtered.slice(0, limit);
    const resetPage = () => setLimit(PAGE);

    return (
        <div className="ov-body">
            <div className="ov-filters">
                <label className="ov-field">
                    <span>Pair</span>
                    <select value={pair} onChange={(e) => { setPair(e.target.value); resetPage(); }}>
                        <option value="">Semua pair</option>
                        {pairs.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                </label>
                <div className="ov-field">
                    <span>Side</span>
                    <div className="ov-seg" role="group" aria-label="Side">
                        {([["", "Semua"], ["LONG", "Long"], ["SHORT", "Short"]] as const).map(([v, l]) => (
                            <button key={l} type="button" className={side === v ? "active" : ""} aria-pressed={side === v}
                                    onClick={() => { setSide(v); resetPage(); }}>{l}</button>
                        ))}
                    </div>
                </div>
                <div className="ov-field">
                    <span>Hasil</span>
                    <div className="ov-seg" role="group" aria-label="Hasil">
                        {([["", "Semua"], ["WIN", "Win"], ["LOSS", "Loss"]] as const).map(([v, l]) => (
                            <button key={l} type="button" className={result === v ? "active" : ""} aria-pressed={result === v}
                                    onClick={() => { setResult(v); resetPage(); }}>{l}</button>
                        ))}
                    </div>
                </div>
                <label className="ov-field ov-push">
                    <span>Cari setup / tag</span>
                    <input value={search} onChange={(e) => { setSearch(e.target.value); resetPage(); }} placeholder="breakdown, fomo…" />
                </label>
            </div>

            <div className="ov-strip">
                <span>Hasil filter: <b>{filtered.length} trade</b></span>
                <span>Net <b className={pnlClass(totals.net)}>{fmtUsd(totals.net, { sign: true })}</b></span>
                <span>Win rate <b>{totals.winRate === null ? "—" : `${totals.winRate.toFixed(1)}%`}</b></span>
                <span>Avg R <b>{fmtR(totals.avgR)}</b></span>
                <span className="ov-push ov-muted">Urut: waktu exit terbaru</span>
            </div>

            {filtered.length === 0 ? (
                <div className="ov-empty-sm">{trades.length === 0 ? "Belum ada trade closed di periode ini." : "Tidak ada trade yang cocok dengan filter."}</div>
            ) : (
                <div className="ov-table-wrap bordered">
                    <table className="ov-table trades">
                        <thead>
                            <tr>
                                <th>Exit</th><th>Wallet</th><th>Pair</th><th>Side</th>
                                <th className="right">Entry → Exit</th><th className="right">Size</th>
                                <th className="right">Net PnL</th><th className="right">R</th><th>Setup / tag</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(({ walletIndex, walletLabel, trade: t }) => {
                                const key = `${walletIndex}:${t.id}`;
                                const open = expanded === key;
                                return (
                                    <Fragment key={key}>
                                        <tr className={`ov-trade ${open ? "open" : ""}`}>
                                            <td>
                                                <button type="button" className="ov-row-link" aria-expanded={open}
                                                        onClick={() => setExpanded(open ? null : key)}>
                                                    <span>{fmtDateTime(t.closedAt)}<span className="ov-sub">{fmtDuration(t.holdingMinutes)}</span></span>
                                                </button>
                                            </td>
                                            <td><span className="ov-wallet-name"><span className="ov-dot" style={{ background: walletColor(walletIndex).fg }} />{walletLabel}</span></td>
                                            <td className="strong">{t.symbol}</td>
                                            <td><span className={`ov-side-chip ${t.side.toLowerCase()}`}>{t.side === "LONG" ? "▲ LONG" : "▼ SHORT"}</span></td>
                                            <td className="right nowrap">{fmtPrice(t.entryPrice)} → {fmtPrice(t.exitPrice)}</td>
                                            <td className="right">{fmtNum(t.size, 6)}</td>
                                            <td className={`right strong ${pnlClass(t.realizedPnl)}`}>{fmtUsd(t.realizedPnl, { sign: true })}</td>
                                            <td className={`right ${pnlClass(t.rMultiple)}`}>{fmtR(t.rMultiple)}</td>
                                            <td>
                                                {t.setup ?? <span className="ov-muted">—</span>}
                                                {t.tags.slice(0, 2).map((g) => <span key={g} className="ov-tag purple">{g}</span>)}
                                                {t.tags.length > 2 && <span className="ov-muted"> +{t.tags.length - 2}</span>}
                                            </td>
                                        </tr>
                                        {open && (
                                            <tr className="ov-detail">
                                                <td colSpan={9}>
                                                    <div className="ov-detail-grid">
                                                        <div><dt>Stop loss</dt><dd>{fmtPrice(t.stopLoss)}</dd></div>
                                                        <div><dt>Take profit</dt><dd>{fmtPrice(t.takeProfit)}</dd></div>
                                                        <div><dt>Risk</dt><dd>{fmtUsd(t.riskAmount)}</dd></div>
                                                        <div><dt>Fee</dt><dd>{fmtUsd(t.fees)}</dd></div>
                                                        <div><dt>Rating</dt><dd className="ov-gold">{t.rating ? "★".repeat(t.rating) + "☆".repeat(5 - t.rating) : "—"}</dd></div>
                                                        <div><dt>Sumber</dt><dd>{t.source === "OKX" ? `OKX${t.externalId ? ` · pos #${t.externalId.split(":")[0]}` : ""}` : "Manual"}</dd></div>
                                                        <div className="wide">
                                                            <dt>Catatan</dt>
                                                            <dd className="ov-notes">{t.notes || <em>Belum ada catatan.</em>}</dd>
                                                            <button type="button" className="ov-link" onClick={() => onOpenWalletJournal(walletIndex)}>
                                                                Buka di Journal {walletLabel} →
                                                            </button>
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            <div className="ov-foot">
                <span>Menampilkan {visible.length} dari {filtered.length}</span>
                {visible.length < filtered.length && (
                    <button type="button" className="ov-btn ov-push" onClick={() => setLimit((l) => l + PAGE)}>Muat {PAGE} lagi</button>
                )}
                <button type="button" className={`ov-btn ghost ${visible.length < filtered.length ? "" : "ov-push"}`}
                        disabled={filtered.length === 0} onClick={() => exportCsv(filtered)}>Export CSV</button>
            </div>
        </div>
    );
}

export default OverallTrades;
