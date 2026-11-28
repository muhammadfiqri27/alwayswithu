import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { fetchClosePosition } from "../../store/slices/WebSocketSlice";
import { fetchExcludedTrades } from "../../store/slices/ExcludedTradesSlice";
import { useCountedClosedPositions } from "../../hooks/useIgnoredTrades";
import ShareCard, { CoinGhostMark, FiqriLogo, type ShareCardData } from "../share-card/ShareCard";
import renderCoinSvg from "../render-coin/RenderCoin";
import PairFilterChip from "../pair-search/PairFilterChip";
import { matchesPair } from "../../utils/pair";
import { fmtDur, fmtPx, fmtStamp, fmtUsdAbs, mapClosedTrade, toShareCardData, type ClosedTrade } from "../../utils/closedTrades";
import "../../style/TradingJourney.scss";

/** Same key as ShareCard, so "hide amounts" is one setting for cards and the share image. */
const HIDE_AMOUNTS_KEY = "fp_share_hide_amounts";

type SideFilter = "" | "LONG" | "SHORT";
type TypeFilter = "" | "PROFIT" | "LOSS";

const readHide = () => {
    try {
        return localStorage.getItem(HIDE_AMOUNTS_KEY) === "1";
    } catch {
        return false;
    }
};

/**
 * "Trading Journey": the wallet's closed positions as a horizontal strip of
 * share-style cards (newest first). Clicking a card opens the existing share
 * modal (save / copy as image).
 */
export default function TradingJourney() {
    const dispatch = useDispatch<AppDispatch>();
    // The Journal page doesn't bootstrap the terminal's data, so load the
    // wallet's closed positions here (also refreshes after a wallet switch).
    useEffect(() => {
        void dispatch(fetchClosePosition());
        void dispatch(fetchExcludedTrades());
    }, [dispatch]);
    // Ignored trades ("abaikan trade ini") never get a card.
    const history = useCountedClosedPositions();
    const historyLoading = useSelector((s: RootState) => s.ws.closedHistoryLoading);
    const historyError = useSelector((s: RootState) => s.ws.closedHistoryError);
    const pairFilter = useSelector((s: RootState) => s.pairFilter.pair);
    const walletLabel = useSelector((s: RootState) => s.wallet.wallets.find((w) => w.index === s.wallet.selectedIndex)?.label);

    const [side, setSide] = useState<SideFilter>("");
    const [type, setType] = useState<TypeFilter>("");
    const [hide, setHide] = useState(readHide);
    const [share, setShare] = useState<ShareCardData | null>(null);
    const trackRef = useRef<HTMLDivElement>(null);

    const trades = useMemo(() => {
        const all = (Array.isArray(history) ? history : []).map((t, i) => mapClosedTrade(t, i));
        return all
            .filter((t) => matchesPair(t.instId, pairFilter))
            .filter((t) => !side || (side === "LONG") === t.isLong)
            .filter((t) => !type || (type === "PROFIT" ? t.pnl > 0 : t.pnl <= 0))
            .sort((a, b) => b.closeTimeMs - a.closeTimeMs);
    }, [history, pairFilter, side, type]);

    const toggleHide = () => {
        setHide((prev) => {
            const next = !prev;
            try {
                localStorage.setItem(HIDE_AMOUNTS_KEY, next ? "1" : "0");
            } catch {
                /* storage unavailable — toggle still works for this session */
            }
            return next;
        });
    };

    const scrollBy = (dir: 1 | -1) => {
        const el = trackRef.current;
        if (el) el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.8), behavior: "smooth" });
    };

    const wins = trades.filter((t) => t.pnl > 0).length;

    return (
        <section className="tj" aria-labelledby="tj-title">
            <header className="tj-head">
                <h2 id="tj-title" className="tj-title">Trading Journey</h2>
                <span className="tj-count">{trades.length} trade{trades.length ? ` · ${wins} profit` : ""}</span>
                <PairFilterChip />
                <div className="tj-controls">
                    <label className="tj-select">
                        <span className="sr-only">Side</span>
                        <select value={side} onChange={(e) => setSide(e.target.value as SideFilter)} aria-label="Side">
                            <option value="">Side: semua</option>
                            <option value="LONG">Long</option>
                            <option value="SHORT">Short</option>
                        </select>
                    </label>
                    <label className="tj-select">
                        <span className="sr-only">Type</span>
                        <select value={type} onChange={(e) => setType(e.target.value as TypeFilter)} aria-label="Type">
                            <option value="">Type: semua</option>
                            <option value="PROFIT">Profit</option>
                            <option value="LOSS">Loss</option>
                        </select>
                    </label>
                    <button type="button" className={`tj-btn ${hide ? "on" : ""}`} onClick={toggleHide} aria-pressed={hide}
                            title="Sembunyikan nominal USDT (juga di gambar share)">
                        {hide ? "$ disembunyikan" : "Sembunyikan $"}
                    </button>
                    <button type="button" className="tj-btn icon" onClick={() => scrollBy(-1)} aria-label="Geser ke kiri">‹</button>
                    <button type="button" className="tj-btn icon" onClick={() => scrollBy(1)} aria-label="Geser ke kanan">›</button>
                </div>
            </header>

            {trades.length === 0 ? (
                <div className="tj-empty" role={historyError ? "alert" : undefined}>
                    {historyError ? `Gagal memuat riwayat posisi: ${historyError}`
                        : historyLoading && (history?.length ?? 0) === 0 ? "Memuat riwayat posisi dari OKX…"
                            : (history?.length ?? 0) === 0 ? "Belum ada posisi closed di wallet ini."
                                : "Tidak ada trade yang cocok dengan filter."}
                </div>
            ) : (
                <div className="tj-track" ref={trackRef} role="list">
                    {trades.map((t) => (
                        <JourneyCard key={t.key} t={t} hide={hide} walletLabel={walletLabel}
                                     onOpen={() => setShare(toShareCardData(t))} />
                    ))}
                </div>
            )}

            {share && <ShareCard data={share} onClose={() => { setShare(null); setHide(readHide()); }} />}
        </section>
    );
}

function JourneyCard({ t, hide, walletLabel, onOpen }: {
    t: ClosedTrade;
    hide: boolean;
    walletLabel?: string;
    onOpen: () => void;
}) {
    const win = t.pnl > 0;
    const pct = `${t.pnlPct > 0 ? "+" : t.pnlPct < 0 ? "−" : ""}${Math.abs(t.pnlPct).toFixed(2)}%`;
    const usd = `${t.pnl > 0 ? "+" : t.pnl < 0 ? "−" : ""}${fmtUsdAbs(t.pnl).slice(1)}`;
    return (
        <div role="listitem" className={`tj-card ${win ? "win" : "loss"}`}>
            {/* Stretched button: the whole card is clickable, while the card body stays valid (non-phrasing) markup. */}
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
                <span className={t.isLong ? "long" : "short"}>{t.isLong ? "Long" : "Short"}</span>
                <span className="tj-sep" aria-hidden="true" />
                <span>{t.lev}x</span>
                <span className="tj-sep" aria-hidden="true" />
                <span>{t.marginType}</span>
            </span>

            {hide ? (
                <span className={`tj-pnl ${win ? "pos" : "neg"}`}>{pct}</span>
            ) : (
                <>
                    <span className={`tj-pnl ${win ? "pos" : "neg"}`}>{usd}<small>USDT</small></span>
                    <span className={`tj-pct ${win ? "pos" : "neg"}`}>{pct}</span>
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
