import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { fetchWallets, selectWallet } from "../../store/slices/WalletSlice";
import { wsActions } from "../../store/slices/WebSocketSlice";
import { setWalletIndex } from "../../services/walletState";
import { api } from "../../services/apiClient";
import type { PortfolioSummaryDto } from "../../services/types";
import { journalApi } from "../../services/journalApi";
import type { OverallStats } from "../../services/journalTypes";
import { rangeStart } from "../journal/journalFormat";
import OverallStatsModal from "../overall/OverallStatsModal";
import { walletColor, walletInitials } from "../overall/walletColors";
import "../../style/WalletSwitcher.scss";

const num = (v?: string | null) => {
    const n = v == null ? NaN : parseFloat(v);
    return Number.isFinite(n) ? n : null;
};

const usd = (v: number | null, sign = false) => {
    if (v === null) return "—";
    const s = v < 0 ? "-" : sign && v > 0 ? "+" : "";
    return `${s}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const equityOf = (s?: PortfolioSummaryDto) => num(s?.combinedEquityUsd) ?? num(s?.totalEq);


/**
 * Real wallet switcher: lists the OKX sub-accounts configured on the backend
 * (GET /api/wallets) with a live equity/uPnL preview, and switches the whole
 * UI (REST defaults, realtime topics, journal, order panel) to the chosen one.
 */
export default function WalletSwitcher() {
    const dispatch = useDispatch<AppDispatch>();
    const { wallets, selectedIndex, error } = useSelector((s: RootState) => s.wallet);

    const [isOpen, setIsOpen] = useState(false);
    const [previewIndex, setPreviewIndex] = useState(selectedIndex);
    const [summaries, setSummaries] = useState<Record<number, PortfolioSummaryDto | undefined>>({});
    const [summaryError, setSummaryError] = useState<string | null>(null);
    const [overallPreview, setOverallPreview] = useState<OverallStats | null>(null);
    const [overallOpen, setOverallOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        dispatch(fetchWallets());
    }, [dispatch]);

    // Close when clicking outside.
    useEffect(() => {
        function onClick(event: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
        }
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, []);

    const open = () => {
        setPreviewIndex(selectedIndex);
        setIsOpen(true);
        setSummaryError(null);
        // Fresh per-wallet numbers every time the popup opens.
        Promise.allSettled(wallets.map((w) => api.getPortfolioSummary(w.index))).then((results) => {
            const next: Record<number, PortfolioSummaryDto | undefined> = {};
            let failed = 0;
            results.forEach((r, i) => {
                if (r.status === "fulfilled") next[wallets[i].index] = r.value;
                else failed++;
            });
            setSummaries(next);
            if (failed > 0) setSummaryError(`${failed} wallet gagal dimuat — cek API key OKX (harus aktif dan read-only)`);
        });
        // Preview numbers for the "Statistik gabungan" button (same 30D default as the popup).
        journalApi.getOverall({ from: rangeStart("30D") })
            .then(setOverallPreview)
            .catch(() => setOverallPreview(null));
    };

    const switchTo = useCallback((index: number) => {
        if (index === selectedIndex) return;
        setWalletIndex(index);
        dispatch(wsActions.resetWalletData());
        dispatch(selectWallet(index));
    }, [dispatch, selectedIndex]);

    const apply = () => {
        setIsOpen(false);
        switchTo(previewIndex);
    };

    const openOverall = () => {
        setIsOpen(false);
        setOverallOpen(true);
    };
    const closeOverall = useCallback(() => setOverallOpen(false), []);
    const openWalletJournal = useCallback((index: number) => {
        setOverallOpen(false);
        switchTo(index);
        window.location.hash = "#/journal";
    }, [switchTo]);

    const active = wallets.find((w) => w.index === selectedIndex);
    const totals = wallets.reduce(
        (acc, w) => {
            const s = summaries[w.index];
            acc.equity += equityOf(s) ?? 0;
            acc.upl += num(s?.totalUpl) ?? 0;
            acc.earn += num(s?.earnEquityUsd) ?? 0;
            return acc;
        },
        { equity: 0, upl: 0, earn: 0 }
    );

    return (
        <div className="wallet-switcher-container" ref={containerRef}>
            <button type="button" className={`wallet-switcher-btn ${isOpen ? "open" : ""}`}
                    onClick={() => (isOpen ? setIsOpen(false) : open())}
                    aria-haspopup="dialog" aria-expanded={isOpen}
                    title={error ?? undefined}>
                <div className="ws-dot" style={{ background: error ? "var(--red)" : active ? "var(--green)" : "var(--text3)" }} />
                <span className="ws-name">{active ? active.label : error ? "Wallet error" : "Memuat wallet…"}</span>
                {active?.simulated && <span className="wallet-tag demo">DEMO</span>}
                <span className={`ws-chevron ${isOpen ? "rotated" : ""}`}>▾</span>
            </button>

            {isOpen && (
                <div className="popup-overlay visible">
                    <div className="popup" role="dialog" aria-label="Pilih wallet">
                        <div className="popup-head">
                            <div>
                                <div className="popup-title">Switch Wallet</div>
                                <div className="popup-sub">{wallets.length} wallet terhubung · OKX</div>
                            </div>
                            <button type="button" className="close-btn" onClick={() => setIsOpen(false)} aria-label="Tutup">×</button>
                        </div>

                        {/* Equity = Trading + Funding (trading capital). Earn is listed on its own and only
                            added in "Total Aset" — it never feeds BALANCE, PnL or Equity History. */}
                        <div className="popup-summary four">
                            <div className="sum-cell">
                                <div className="sum-v white">{usd(totals.equity)}</div>
                                <div className="sum-l" title="Trading + Funding">Equity</div>
                            </div>
                            <div className="sum-cell">
                                <div className="sum-v gold">{usd(totals.earn)}</div>
                                <div className="sum-l">Earn</div>
                            </div>
                            <div className="sum-cell total">
                                <div className="sum-v white">{usd(totals.equity + totals.earn)}</div>
                                <div className="sum-l">Total Aset</div>
                            </div>
                            <div className="sum-cell">
                                <div className={`sum-v ${totals.upl >= 0 ? "green" : "red"}`}>{usd(totals.upl, true)}</div>
                                <div className="sum-l">Unrealized PnL</div>
                            </div>
                        </div>

                        <button type="button" className="ws-overall" onClick={openOverall}>
                            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                                <circle cx="6.5" cy="9" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                                <circle cx="11.5" cy="9" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                            </svg>
                            <span className="ws-overall-text">
                                <span className="ws-overall-title">Statistik gabungan</span>
                                <span className="ws-overall-sub">
                                    {overallPreview
                                        ? `${overallPreview.summary.totalTrades} trade · ${overallPreview.wallets.filter((w) => w.included).length} wallet · 30D`
                                        : "Semua wallet · 30D"}
                                </span>
                            </span>
                            {overallPreview && overallPreview.summary.totalTrades > 0 && (
                                <span className={`ws-overall-pnl ${overallPreview.summary.netPnl < 0 ? "red" : "green"}`}>
                                    {usd(overallPreview.summary.netPnl, true)}
                                </span>
                            )}
                            <span className="ws-overall-arrow" aria-hidden="true">→</span>
                        </button>

                        {summaryError && <div className="ws-error">{summaryError}</div>}

                        <div className="wallet-list" role="listbox" aria-label="Wallet">
                            {wallets.map((w) => {
                                const s = summaries[w.index];
                                const upl = num(s?.totalUpl);
                                const color = walletColor(w.index);
                                const isPreview = w.index === previewIndex;
                                return (
                                    <div key={w.index} role="option" aria-selected={isPreview} tabIndex={0}
                                         className={`witem ${isPreview ? "selected" : ""}`}
                                         onClick={() => setPreviewIndex(w.index)}
                                         onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setPreviewIndex(w.index); }}>
                                        <div className="witem-icon" style={{ background: color.bg, color: color.fg }}>
                                            {walletInitials(w.label)}
                                        </div>
                                        <div className="witem-info">
                                            <div className="witem-name">
                                                <span className={s ? "live-dot" : "idle-dot"} />
                                                {w.label}
                                                {w.index === selectedIndex && <span className="wallet-tag">active</span>}
                                                {w.simulated && <span className="wallet-tag demo">DEMO</span>}
                                            </div>
                                            <div className="witem-sub">
                                                {s ? `${s.openPositions ?? 0} posisi · ${s.activeOrders ?? 0} order` : "Memuat…"}
                                                {s && (num(s.earnEquityUsd) ?? 0) > 0 && ` · Earn ${usd(num(s.earnEquityUsd))}`}
                                            </div>
                                        </div>
                                        <div className="witem-right">
                                            <div className="witem-bal">{usd(equityOf(s))}</div>
                                            <div className={`witem-pnl ${upl !== null && upl < 0 ? "red" : "green"}`}>{usd(upl, true)}</div>
                                        </div>
                                        <div className={isPreview ? "selected-mark" : "unsel-mark"}>{isPreview && "✓"}</div>
                                    </div>
                                );
                            })}
                            {wallets.length <= 1 && (
                                <div className="ws-hint">
                                    Tambah sub-account: buat API key read-only di sub-account tsb di OKX, lalu isi secret Worker
                                    <code> OKX_API_KEY_1</code>, <code>OKX_API_SECRET_1</code>, <code>OKX_API_PASSPHRASE_1</code>
                                    {" "}(pakai <code>wrangler secret put</code>) dan deploy ulang.
                                </div>
                            )}
                        </div>

                        <div className="popup-footer">
                            <span className="footer-tip">Pilih wallet, lalu Apply</span>
                            <button type="button" className="apply-btn" onClick={apply}>Apply →</button>
                        </div>
                    </div>
                </div>
            )}

            {overallOpen && <OverallStatsModal onClose={closeOverall} onOpenWalletJournal={openWalletJournal} />}
        </div>
    );
}
