import { Fragment, useMemo, useState } from "react";
import type { JournalTrade } from "../../services/journalTypes";
import { fmtDateTime, fmtDuration, fmtNum, fmtPct, fmtPrice, fmtR, fmtUsd, pnlClass } from "./journalFormat";

interface Props {
    trades: JournalTrade[];
    loading: boolean;
    onEdit: (trade: JournalTrade) => void;
    /** "Tautkan ke OKX" for manual rows. */
    onLink: (trade: JournalTrade) => void;
    /** "Abaikan trade ini" / undo. */
    onToggleExcluded: (trade: JournalTrade) => Promise<void>;
    onDelete: (trade: JournalTrade) => Promise<void>;
}

type SortKey = "openedAt" | "symbol" | "realizedPnl" | "rMultiple" | "size";

const COLUMNS: { key: SortKey | null; label: string; align?: "right" }[] = [
    { key: "openedAt", label: "Entry" },
    { key: "symbol", label: "Pair" },
    { key: null, label: "Side" },
    { key: null, label: "Entry / Exit", align: "right" },
    { key: "size", label: "Size", align: "right" },
    { key: "realizedPnl", label: "Net PnL", align: "right" },
    { key: "rMultiple", label: "R", align: "right" },
    { key: null, label: "Setup / Tags" },
    { key: null, label: "" },
];

function JournalTradeTable({ trades, loading, onEdit, onLink, onToggleExcluded, onDelete }: Props) {
    const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "openedAt", dir: -1 });
    const [expanded, setExpanded] = useState<number | null>(null);
    const [confirmId, setConfirmId] = useState<number | null>(null);
    const [deleting, setDeleting] = useState<number | null>(null);
    const [excluding, setExcluding] = useState<number | null>(null);

    const toggleExcluded = async (t: JournalTrade) => {
        setExcluding(t.id);
        try {
            await onToggleExcluded(t);
        } finally {
            setExcluding(null);
        }
    };

    const sorted = useMemo(() => {
        const val = (t: JournalTrade): number | string => {
            switch (sort.key) {
                case "openedAt": return new Date(t.openedAt).getTime();
                case "symbol": return t.symbol;
                case "realizedPnl": return t.realizedPnl ?? Number.NEGATIVE_INFINITY;
                case "rMultiple": return t.rMultiple ?? Number.NEGATIVE_INFINITY;
                case "size": return t.notional ?? 0;
            }
        };
        return [...trades].sort((a, b) => {
            const va = val(a);
            const vb = val(b);
            return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
        });
    }, [trades, sort]);

    const toggleSort = (key: SortKey) =>
        setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));

    const handleDelete = async (t: JournalTrade) => {
        setDeleting(t.id);
        try {
            await onDelete(t);
        } finally {
            setDeleting(null);
            setConfirmId(null);
        }
    };

    if (!loading && trades.length === 0) {
        return (
            <div className="j-empty">
                <div className="j-empty-title">Belum ada trade di periode ini</div>
                <p>Klik <b>+ Catat Trade</b> untuk input manual, atau <b>Import OKX</b> untuk menarik posisi yang sudah closed.</p>
            </div>
        );
    }

    return (
        <div className="j-table-wrap">
            <table className="j-table">
                <thead>
                    <tr>
                        {COLUMNS.map((c, i) => (
                            <th key={i} className={c.align === "right" ? "right" : ""}
                                aria-sort={c.key && sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                                {c.key ? (
                                    <button type="button" className="j-sort" onClick={() => toggleSort(c.key as SortKey)}>
                                        {c.label}
                                        {sort.key === c.key && <span aria-hidden="true">{sort.dir === 1 ? " ↑" : " ↓"}</span>}
                                    </button>
                                ) : c.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {sorted.map((t) => {
                        const isOpen = expanded === t.id;
                        return (
                            <Fragment key={t.id}>
                                <tr className={`j-row ${isOpen ? "expanded" : ""} ${t.excluded ? "excluded" : ""}`}
                                    onClick={() => setExpanded(isOpen ? null : t.id)}>
                                    <td>
                                        <div className="j-cell-main">{fmtDateTime(t.openedAt)}</div>
                                        <div className="j-cell-sub">
                                            {t.status === "OPEN" ? <span className="j-status open">OPEN</span> : fmtDuration(t.holdingMinutes)}
                                        </div>
                                    </td>
                                    <td>
                                        <div className="j-cell-main">
                                            {t.symbol}
                                            {t.excluded && <span className="j-excluded-chip" title="Tidak dihitung di statistik">DIABAIKAN</span>}
                                            {t.checklist && (
                                                <span className="j-checklist-chip"
                                                      title={`Dibuka dari tab Trade dengan checklist ${t.checklist.items.filter((i) => i.passed).length}/${t.checklist.items.length}`}>
                                                    ✓ CHECKLIST
                                                </span>
                                            )}
                                        </div>
                                        <div className="j-cell-sub">{t.exchange ?? "—"}{t.leverage ? ` · ${fmtNum(t.leverage)}x` : ""}</div>
                                    </td>
                                    <td>
                                        <span className={`j-side ${t.side.toLowerCase()}`}>{t.side === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>
                                    </td>
                                    <td className="right">
                                        <div className="j-cell-main">{fmtPrice(t.entryPrice)}</div>
                                        <div className="j-cell-sub">{fmtPrice(t.exitPrice)}</div>
                                    </td>
                                    <td className="right">
                                        <div className="j-cell-main">{fmtNum(t.size, 6)}</div>
                                        <div className="j-cell-sub">{fmtUsd(t.notional, { digits: 0 })}</div>
                                    </td>
                                    <td className="right">
                                        <div className={`j-cell-main j-pnl ${pnlClass(t.realizedPnl)}`}>
                                            {t.status === "OPEN" ? "—" : fmtUsd(t.realizedPnl, { sign: true })}
                                        </div>
                                        <div className="j-cell-sub">{t.status === "OPEN" ? "" : fmtPct(t.roePct, true)}</div>
                                    </td>
                                    <td className={`right j-pnl ${pnlClass(t.rMultiple)}`}>{fmtR(t.rMultiple)}</td>
                                    <td>
                                        {t.setup && <div className="j-cell-main">{t.setup}</div>}
                                        <div className="j-tag-list">
                                            {t.tags.slice(0, 3).map((tag) => <span key={tag} className="j-tag small">{tag}</span>)}
                                            {t.tags.length > 3 && <span className="j-cell-sub">+{t.tags.length - 3}</span>}
                                        </div>
                                    </td>
                                    <td className="right" onClick={(e) => e.stopPropagation()}>
                                        <div className="j-actions">
                                        {confirmId === t.id ? (
                                            <>
                                                <button type="button" className="j-btn danger xs" disabled={deleting === t.id}
                                                        onClick={() => handleDelete(t)}>
                                                    {deleting === t.id ? "…" : "Hapus"}
                                                </button>
                                                <button type="button" className="j-btn ghost xs" onClick={() => setConfirmId(null)}>Batal</button>
                                            </>
                                        ) : (
                                            <>
                                                <button type="button" className={`j-icon-btn ${t.excluded ? "on" : ""}`}
                                                        disabled={excluding === t.id}
                                                        onClick={() => void toggleExcluded(t)}
                                                        aria-label={t.excluded ? `Hitung lagi trade ${t.symbol}` : `Abaikan trade ${t.symbol} dari statistik`}
                                                        title={t.excluded ? "Batalkan abaikan (hitung lagi di statistik)" : "Abaikan dari statistik (trade test)"}>
                                                    {excluding === t.id ? "…" : "⊘"}
                                                </button>
                                                {t.source === "MANUAL" && (
                                                    <button type="button" className="j-icon-btn" onClick={() => onLink(t)}
                                                            aria-label={`Tautkan trade ${t.symbol} ke OKX`} title="Tautkan ke posisi OKX">🔗</button>
                                                )}
                                                <button type="button" className="j-icon-btn" aria-label={`Edit trade ${t.symbol}`} onClick={() => onEdit(t)}>✎</button>
                                                <button type="button" className="j-icon-btn" aria-label={`Hapus trade ${t.symbol}`} onClick={() => setConfirmId(t.id)}>🗑</button>
                                            </>
                                        )}
                                        </div>
                                    </td>
                                </tr>
                                {isOpen && (
                                    <tr className="j-detail-row">
                                        <td colSpan={COLUMNS.length}>
                                            <div className="j-detail">
                                                <dl>
                                                    <div><dt>Stop loss</dt><dd>{fmtPrice(t.stopLoss)}</dd></div>
                                                    <div><dt>Take profit</dt><dd>{fmtPrice(t.takeProfit)}</dd></div>
                                                    <div><dt>Risk</dt><dd>{fmtUsd(t.riskAmount)}</dd></div>
                                                    <div><dt>Planned R:R</dt><dd>{t.plannedRiskReward !== null ? `1 : ${fmtNum(t.plannedRiskReward)}` : "—"}</dd></div>
                                                    <div><dt>Gross PnL</dt><dd className={pnlClass(t.grossPnl)}>{fmtUsd(t.grossPnl, { sign: true })}</dd></div>
                                                    <div><dt>Fee</dt><dd>{fmtUsd(t.fees)}</dd></div>
                                                    <div><dt>Move</dt><dd className={pnlClass(t.returnPct)}>{fmtPct(t.returnPct, true)}</dd></div>
                                                    <div><dt>Exit</dt><dd>{fmtDateTime(t.closedAt)}</dd></div>
                                                    <div><dt>Timeframe</dt><dd>{t.timeframe ?? "—"}</dd></div>
                                                    <div><dt>Emosi</dt><dd>{t.emotion ?? "—"}</dd></div>
                                                    <div><dt>Rating</dt><dd>{t.rating ? "★".repeat(t.rating) + "☆".repeat(5 - t.rating) : "—"}</dd></div>
                                                    <div><dt>Sumber</dt><dd>{t.source === "OKX"
                                                        ? `OKX${t.externalId ? ` · pos #${t.externalId.split(":")[0]}` : ""}`
                                                        : "Manual"}</dd></div>
                                                </dl>
                                                {t.tags.length > 0 && (
                                                    <div className="j-tag-list">{t.tags.map((tag) => <span key={tag} className="j-tag small">{tag}</span>)}</div>
                                                )}
                                                <p className="j-notes">{t.notes || <em>Belum ada catatan.</em>}</p>
                                                {t.checklist && (
                                                    <div className="j-checklist">
                                                        <div className="j-checklist-head">
                                                            Checklist pra-trade · {t.checklist.items.filter((i) => i.passed).length}/{t.checklist.items.length}
                                                            {t.checklist.placedAt && <span> · order {fmtDateTime(t.checklist.placedAt)}</span>}
                                                            {t.checklist.riskPct !== null && <span> · risk {fmtNum(t.checklist.riskPct)}%</span>}
                                                        </div>
                                                        <ul>
                                                            {t.checklist.items.map((i, idx) => (
                                                                <li key={idx} className={i.passed ? "ok" : "bad"}>
                                                                    <span aria-hidden="true">{i.passed ? "✓" : "✗"}</span> {i.label}
                                                                    {i.detail && <small> · {i.detail}</small>}
                                                                </li>
                                                            ))}
                                                        </ul>
                                                        <p><b>Alasan entry:</b> {t.checklist.entryReason}</p>
                                                    </div>
                                                )}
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
    );
}

export default JournalTradeTable;
