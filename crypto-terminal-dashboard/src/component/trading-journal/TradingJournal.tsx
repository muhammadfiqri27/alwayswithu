import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { fetchClosePosition } from "../../store/slices/WebSocketSlice";
import ShareCard, { CoinGhostMark, FiqriLogo, type ShareCardData } from "../share-card/ShareCard";
import renderCoinSvg from "../render-coin/RenderCoin";
import PairFilterChip from "../pair-search/PairFilterChip";
import { matchesPair } from "../../utils/pair";
import { fmtDur, fmtPx, fmtStamp, fmtUsdAbs, mapClosedTrade, toShareCardData, type ClosedTrade } from "../../utils/closedTrades";
import { useCurrency } from "../../currency/useCurrency";
import { loadJournal, useJournal } from "../../journal/journalStore";
import JournalNoteModal from "./JournalNoteModal";
import "../../style/TradingJournal.scss";

/** Same key as ShareCard, so "hide amounts" is one setting for the cards and the share image. */
const HIDE_AMOUNTS_KEY = "fp_share_hide_amounts";

// ---- Export helpers -------------------------------------------------------

/** Build a row for each trade (with journal note if any) and trigger a file download. */
function exportTrades(trades: ClosedTrade[], notes: Record<string, import("../../services/types").JournalNote>, format: "xlsx" | "csv") {
    const rows = trades.map((t) => {
        const n = notes[t.key];
        return {
            Date: new Date(t.closeTimeMs).toISOString().replace("T", " ").slice(0, 19),
            Pair: `${t.coin}USDT`,
            Direction: t.isLong ? "Long" : "Short",
            Leverage: t.lev,
            "Margin Type": t.marginType,
            "Entry Price": t.entryPrice,
            "Exit Price": t.exitPrice,
            "Duration (min)": t.durationMin,
            "PnL (USD)": t.pnl,
            "PnL (%)": parseFloat(t.pnlPct.toFixed(4)),
            "Fee (USD)": t.fee,
            "Margin (USD)": t.margin,
            "SL (planned)": n?.sl ?? "",
            "TP (planned)": n?.tp ?? "",
            "Size (USDT)": n?.size ?? "",
            Notes: n?.notes ?? "",
        };
    });

    if (format === "csv") {
        const headers = Object.keys(rows[0] ?? {});
        const esc = (v: unknown) => {
            const s = String(v ?? "");
            return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const csv = [headers.map(esc).join(","), ...rows.map((r) => Object.values(r).map(esc).join(","))].join("\n");
        const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `trading_journal_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    } else {
        // xlsx: dynamic import to keep bundle size in check
        import("xlsx").then(({ utils, writeFile }) => {
            const ws = utils.json_to_sheet(rows);
            const wb = utils.book_new();
            utils.book_append_sheet(wb, ws, "Journal");
            writeFile(wb, `trading_journal_${new Date().toISOString().slice(0, 10)}.xlsx`);
        }).catch(() => { /* fallback: should not happen, xlsx is bundled */ });
    }
}

/** Cards rendered per step; the rest is behind the "tampilkan lagi" tile (keeps phones light). */
const PAGE_SIZE = 24;

type SideFilter = "" | "LONG" | "SHORT";
type TypeFilter = "" | "PROFIT" | "LOSS";

const readHide = () => {
    try {
        return localStorage.getItem(HIDE_AMOUNTS_KEY) === "1";
    } catch {
        return false;
    }
};

const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
const tone = (n: number) => (n > 0 ? "tj-up" : n < 0 ? "tj-down" : "");
const fmtPct = (n: number) => `${sign(n)}${Math.abs(n).toFixed(2)}%`;
/** Signed amount in the display currency (the symbol is part of fmtUsdAbs). */
const fmtUsd = (n: number) => `${sign(n)}${fmtUsdAbs(n)}`;

/** Totals of the trades currently shown (after the filters). */
function summarize(trades: ClosedTrade[]) {
    let net = 0;
    let wins = 0;
    let best: ClosedTrade | null = null;
    let worst: ClosedTrade | null = null;
    for (const t of trades) {
        net += t.pnl;
        if (t.pnl > 0) wins += 1;
        if (!best || t.pnl > best.pnl) best = t;
        if (!worst || t.pnl < worst.pnl) worst = t;
    }
    const count = trades.length;
    return { count, wins, losses: count - wins, net, winRate: count ? (wins / count) * 100 : 0, best, worst };
}

/**
 * Trading Journal: the wallet's closed OKX positions as a swipeable strip of share-style cards
 * (newest first), with a short summary of what is on screen. Tapping a card opens the share
 * modal (save / copy as image). Read-only: everything comes from the positions-history endpoint,
 * nothing is stored or sent anywhere else.
 */
export default function TradingJournal() {
    const dispatch = useDispatch<AppDispatch>();
    useCurrency(); // re-render when the display currency or rate changes

    const history = useSelector((s: RootState) => s.ws.closedPositionsHistory);
    const historyLoading = useSelector((s: RootState) => s.ws.closedHistoryLoading);
    const historyError = useSelector((s: RootState) => s.ws.closedHistoryError);
    const pairFilter = useSelector((s: RootState) => s.pairFilter.pair);
    const walletLabel = useSelector((s: RootState) => s.wallet.wallets.find((w) => w.index === s.wallet.selectedIndex)?.label);

    const [side, setSide] = useState<SideFilter>("");
    const [type, setType] = useState<TypeFilter>("");
    const [hide, setHide] = useState(readHide);
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [share, setShare] = useState<ShareCardData | null>(null);
    const [editTrade, setEditTrade] = useState<ClosedTrade | null>(null);
    const trackRef = useRef<HTMLDivElement>(null);

    // Load journal notes once on mount
    useEffect(() => { void loadJournal(); }, []);

    const { notes } = useJournal();
    const rows = Array.isArray(history) ? history : [];

    const trades = useMemo(() => {
        const all = (Array.isArray(history) ? history : []).map((t, i) => mapClosedTrade(t, i));
        return all
            .filter((t) => matchesPair(t.instId, pairFilter))
            .filter((t) => !side || (side === "LONG") === t.isLong)
            .filter((t) => !type || (type === "PROFIT" ? t.pnl > 0 : t.pnl <= 0))
            .sort((a, b) => b.closeTimeMs - a.closeTimeMs);
    }, [history, pairFilter, side, type]);

    const stats = useMemo(() => summarize(trades), [trades]);
    const visible = trades.slice(0, limit);
    const remaining = trades.length - visible.length;

    const changeSide = (v: SideFilter) => {
        setSide(v);
        setLimit(PAGE_SIZE);
    };
    const changeType = (v: TypeFilter) => {
        setType(v);
        setLimit(PAGE_SIZE);
    };

    const toggleHide = () => {
        setHide((prev) => {
            const next = !prev;
            try {
                localStorage.setItem(HIDE_AMOUNTS_KEY, next ? "1" : "0");
            } catch {
                /* storage unavailable: the toggle still works for this session */
            }
            return next;
        });
    };

    const scrollBy = (dir: 1 | -1) => {
        const el = trackRef.current;
        if (el) el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.8), behavior: "smooth" });
    };

    const loadingFirst = historyLoading && rows.length === 0;

    return (
        <section className="tj" aria-labelledby="tj-title">
            <header className="tj-head">
                <h2 id="tj-title" className="tj-title">Trading Journal</h2>
                <span className="tj-count">
                    {stats.count} trade{stats.count ? ` · ${stats.wins} profit` : ""}
                </span>
                <PairFilterChip />
                <div className="tj-controls">
                    <label className="tj-select">
                        <span className="sr-only">Side</span>
                        <select value={side} onChange={(e) => changeSide(e.target.value as SideFilter)} aria-label="Side">
                            <option value="">Side: semua</option>
                            <option value="LONG">Long</option>
                            <option value="SHORT">Short</option>
                        </select>
                    </label>
                    <label className="tj-select">
                        <span className="sr-only">Type</span>
                        <select value={type} onChange={(e) => changeType(e.target.value as TypeFilter)} aria-label="Type">
                            <option value="">Type: semua</option>
                            <option value="PROFIT">Profit</option>
                            <option value="LOSS">Loss</option>
                        </select>
                    </label>
                    <button type="button" className={`tj-btn ${hide ? "on" : ""}`} onClick={toggleHide} aria-pressed={hide}
                            title="Sembunyikan nominal uang (juga di gambar share)">
                        {hide ? "$ disembunyikan" : "Sembunyikan $"}
                    </button>
                    {trades.length > 0 && (
                        <span className="tj-export-btns">
                            <button type="button" className="tj-btn" onClick={() => exportTrades(trades, notes, "xlsx")}
                                    title="Export ke Excel (.xlsx)">↓ Excel</button>
                            <button type="button" className="tj-btn" onClick={() => exportTrades(trades, notes, "csv")}
                                    title="Export ke CSV">↓ CSV</button>
                        </span>
                    )}
                    <span className="tj-arrows">
                        <button type="button" className="tj-btn icon" onClick={() => scrollBy(-1)} aria-label="Geser ke kiri">‹</button>
                        <button type="button" className="tj-btn icon" onClick={() => scrollBy(1)} aria-label="Geser ke kanan">›</button>
                    </span>
                </div>
            </header>

            {stats.count > 0 && (
                <dl className="tj-stats" aria-label="Ringkasan trade yang tampil">
                    <div>
                        <dt>Net PnL</dt>
                        <dd className={hide ? "" : tone(stats.net)}>
                            {hide ? <span aria-label="disembunyikan">••••</span> : <>{fmtUsd(stats.net)}</>}
                        </dd>
                    </div>
                    <div>
                        <dt>Win rate</dt>
                        <dd>{stats.winRate.toFixed(0)}%<small>{stats.wins}W · {stats.losses}L</small></dd>
                    </div>
                    {stats.best && (
                        <div>
                            <dt>Terbaik</dt>
                            <dd className={tone(stats.best.pnl)}>
                                {hide ? fmtPct(stats.best.pnlPct) : fmtUsd(stats.best.pnl)}<small>{stats.best.coin}</small>
                            </dd>
                        </div>
                    )}
                    {stats.worst && (
                        <div>
                            <dt>Terburuk</dt>
                            <dd className={tone(stats.worst.pnl)}>
                                {hide ? fmtPct(stats.worst.pnlPct) : fmtUsd(stats.worst.pnl)}<small>{stats.worst.coin}</small>
                            </dd>
                        </div>
                    )}
                </dl>
            )}

            {loadingFirst ? (
                <div className="tj-track" aria-busy="true">
                    <span className="sr-only" role="status">Memuat riwayat posisi dari OKX…</span>
                    <div className="tj-skel" aria-hidden="true" />
                    <div className="tj-skel" aria-hidden="true" />
                    <div className="tj-skel" aria-hidden="true" />
                </div>
            ) : trades.length === 0 ? (
                <div className="tj-empty" role={historyError ? "alert" : undefined}>
                    {historyError ? (
                        <>
                            <span>Gagal memuat riwayat posisi: {historyError}</span>
                            <button type="button" className="tj-btn" onClick={() => void dispatch(fetchClosePosition())}>Coba lagi</button>
                        </>
                    ) : rows.length === 0 ? "Belum ada posisi closed di wallet ini."
                        : "Tidak ada trade yang cocok dengan filter."}
                </div>
            ) : (
                <div className="tj-track" ref={trackRef} role="list">
                    {visible.map((t) => (
                        <JournalCard key={t.key} t={t} hide={hide} walletLabel={walletLabel}
                                     hasNote={!!notes[t.key]}
                                     onOpen={() => setShare(toShareCardData(t))}
                                     onEdit={() => setEditTrade(t)} />
                    ))}
                    {remaining > 0 && (
                        <div role="listitem" className="tj-more">
                            <button type="button" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                                <b>Tampilkan lagi</b>
                                <span>{remaining} trade tersisa</span>
                            </button>
                        </div>
                    )}
                </div>
            )}

            {share && <ShareCard data={share} onClose={() => { setShare(null); setHide(readHide()); }} />}
            {editTrade && <JournalNoteModal trade={editTrade} onClose={() => setEditTrade(null)} />}
        </section>
    );
}

function JournalCard({ t, hide, walletLabel, hasNote, onOpen, onEdit }: {
    t: ClosedTrade;
    hide: boolean;
    walletLabel?: string;
    hasNote: boolean;
    onOpen: () => void;
    onEdit: () => void;
}) {
    useCurrency();
    const result = t.pnl > 0 ? "win" : t.pnl < 0 ? "loss" : "flat";
    const dir = tone(t.pnl);
    const pct = fmtPct(t.pnlPct);
    const usd = fmtUsd(t.pnl);
    return (
        <div role="listitem" className={`tj-card ${result}`}>
            {/* Stretched button: the whole card is tappable while the card body stays valid markup. */}
            <button type="button" className="tj-hit" onClick={onOpen}
                    aria-label={`${t.coin}USDT ${t.isLong ? "long" : "short"} ${t.lev}x, ${hide ? pct : `${usd}, ${pct}`}. Buka kartu share`} />
            {/* Pencil button — above hit area z-index */}
            <button type="button" className={`tj-edit-btn${hasNote ? " has-note" : ""}`}
                    onClick={(e) => { e.stopPropagation(); onEdit(); }}
                    aria-label={hasNote ? "Edit catatan jurnal" : "Tambah catatan jurnal"}
                    title={hasNote ? "Edit catatan" : "Tambah catatan"}>
                {hasNote ? "✏️" : "✏"}
            </button>
            <span className="tj-ghost" aria-hidden="true"><CoinGhostMark symbol={t.coin} /></span>

            <span className="tj-card-top">
                <FiqriLogo size={22} />
                <span className="tj-brand">
                    <b>Portfolio Terminal</b>
                    <span>{fmtStamp(t.closeTimeMs)}</span>
                </span>
            </span>

            <span className="tj-pair">{t.coin}USDT Perpetual</span>
            <span className="tj-meta">
                <span className={`tj-side ${t.isLong ? "long" : "short"}`}>{t.isLong ? "Long" : "Short"}</span>
                <span className="tj-sep" aria-hidden="true" />
                <span>{t.lev}x</span>
                <span className="tj-sep" aria-hidden="true" />
                <span>{t.marginType}</span>
            </span>

            {hide ? (
                <span className={`tj-pnl ${dir}`}>{pct}</span>
            ) : (
                <>
                    <span className={`tj-pnl ${dir}`}>{usd}</span>
                    <span className={`tj-pct ${dir}`}>{pct}</span>
                </>
            )}

            <span className="tj-prices">
                <span><small>Entry Price</small>{fmtPx(t.entryPrice)}</span>
                <span><small>Exit Price</small>{fmtPx(t.exitPrice)}</span>
            </span>

            <div className="tj-foot">
                <div className="tj-coin">{renderCoinSvg(t.coin, 22)}</div>
                <span className="tj-foot-text">
                    <b>OKX Futures</b>
                    <span>{walletLabel ?? "wallet"} · {fmtDur(t.durationMin)}</span>
                </span>
                <span className="tj-share" aria-hidden="true">Share ↗</span>
            </div>
        </div>
    );
}
