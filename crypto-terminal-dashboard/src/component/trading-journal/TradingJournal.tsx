import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { fetchClosePosition } from "../../store/slices/WebSocketSlice";
import ShareCard, { CoinGhostMark, FiqriLogo, type ShareCardData } from "../share-card/ShareCard";
import renderCoinSvg from "../render-coin/RenderCoin";
import PairFilterChip from "../pair-search/PairFilterChip";
import { matchesPair } from "../../utils/pair";
import { fmtDur, fmtPx, fmtStamp, fmtUsdAbs, mapClosedTrade, toShareCardData, type ClosedTrade } from "../../utils/closedTrades";
import "../../style/TradingJournal.scss";

/** Same key as ShareCard, so "hide amounts" is one setting for the cards and the share image. */
const HIDE_AMOUNTS_KEY = "fp_share_hide_amounts";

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
/** Signed amount without the "$" (the unit is shown next to it as "USDT"). */
const fmtUsd = (n: number) => `${sign(n)}${fmtUsdAbs(n).slice(1)}`;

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

    // The Calculator tab does not bootstrap the Terminal's data, so load the closed positions here.
    // The page is keyed by wallet (App.tsx), so this also runs again after a wallet switch.
    useEffect(() => {
        void dispatch(fetchClosePosition());
    }, [dispatch]);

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
    const trackRef = useRef<HTMLDivElement>(null);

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
                            title="Sembunyikan nominal USDT (juga di gambar share)">
                        {hide ? "$ disembunyikan" : "Sembunyikan $"}
                    </button>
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
                            {hide ? <span aria-label="disembunyikan">••••</span> : <>{fmtUsd(stats.net)}<small>USDT</small></>}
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
                                     onOpen={() => setShare(toShareCardData(t))} />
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
        </section>
    );
}

function JournalCard({ t, hide, walletLabel, onOpen }: {
    t: ClosedTrade;
    hide: boolean;
    walletLabel?: string;
    onOpen: () => void;
}) {
    const result = t.pnl > 0 ? "win" : t.pnl < 0 ? "loss" : "flat";
    const dir = tone(t.pnl);
    const pct = fmtPct(t.pnlPct);
    const usd = fmtUsd(t.pnl);
    return (
        <div role="listitem" className={`tj-card ${result}`}>
            {/* Stretched button: the whole card is tappable while the card body stays valid markup. */}
            <button type="button" className="tj-hit" onClick={onOpen}
                    aria-label={`${t.coin}USDT ${t.isLong ? "long" : "short"} ${t.lev}x, ${hide ? pct : `${usd} USDT, ${pct}`}. Buka kartu share`} />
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
                    <span className={`tj-pnl ${dir}`}>{usd}<small>USDT</small></span>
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
