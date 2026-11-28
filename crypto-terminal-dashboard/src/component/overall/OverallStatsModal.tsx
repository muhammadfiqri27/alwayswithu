import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { journalApi } from "../../services/journalApi";
import type { OverallStats, OverallTrade } from "../../services/journalTypes";
import { RANGES, rangeStart, type RangeKey } from "../journal/journalFormat";
import OverallSummary from "./OverallSummary";
import OverallTrades from "./OverallTrades";
import { walletColor } from "./walletColors";
import "../../style/Overall.scss";

interface Props {
    onClose: () => void;
    /** Switch to that wallet and open its Journal page. */
    onOpenWalletJournal: (walletIndex: number) => void;
}

type Tab = "summary" | "trades";

/**
 * "Statistik gabungan" popup: every wallet's journal combined. Opened from
 * the wallet switcher. Rendered in a portal so the navbar's stacking context
 * can't clip it.
 */
function OverallStatsModal({ onClose, onOpenWalletJournal }: Props) {
    const [tab, setTab] = useState<Tab>("summary");
    const [range, setRange] = useState<RangeKey>("30D");
    /** undefined = every non-demo wallet; otherwise the indexes the user kept. */
    const [walletFilter, setWalletFilter] = useState<number[] | undefined>(undefined);
    const closeRef = useRef<HTMLButtonElement>(null);

    const from = useMemo(() => rangeStart(range), [range]);
    const filters = useMemo(() => ({ from, wallets: walletFilter }), [from, walletFilter]);
    const key = JSON.stringify(filters);

    // Derived loading: a result counts only when its key matches what's on screen.
    const [stats, setStats] = useState<{ key: string; data: OverallStats | null; error: string | null }>({ key: "", data: null, error: null });
    const [trades, setTrades] = useState<{ key: string; data: OverallTrade[]; error: string | null }>({ key: "", data: [], error: null });
    const statsLoading = stats.key !== key;
    const tradesLoading = trades.key !== key;

    useEffect(() => {
        let cancelled = false;
        journalApi.getOverall(filters)
            .then((data) => { if (!cancelled) setStats({ key, data, error: null }); })
            .catch((e: unknown) => { if (!cancelled) setStats((p) => ({ ...p, key, error: e instanceof Error ? e.message : "Gagal memuat statistik." })); });
        return () => { cancelled = true; };
    }, [filters, key]);

    useEffect(() => {
        if (tab !== "trades") return;
        let cancelled = false;
        journalApi.getOverallTrades(filters)
            .then((data) => { if (!cancelled) setTrades({ key, data, error: null }); })
            .catch((e: unknown) => { if (!cancelled) setTrades((p) => ({ ...p, key, error: e instanceof Error ? e.message : "Gagal memuat trade." })); });
        return () => { cancelled = true; };
    }, [tab, filters, key]);

    useEffect(() => {
        closeRef.current?.focus();
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = prevOverflow;
        };
    }, [onClose]);

    // Wallet chips come from the last stats response (keeps showing while reloading).
    const wallets = stats.data?.wallets ?? [];
    const countable = wallets.filter((w) => !w.simulated && !w.note);
    const isOn = (index: number) => (walletFilter ? walletFilter.includes(index) : countable.some((w) => w.index === index));
    const toggleWallet = (index: number) => {
        const current = walletFilter ?? countable.map((w) => w.index);
        const next = current.includes(index) ? current.filter((i) => i !== index) : [...current, index].sort((a, b) => a - b);
        // Back to "all" when every countable wallet is on again, so new wallets are picked up too.
        setWalletFilter(next.length === countable.length ? undefined : next);
    };
    const includedCount = wallets.filter((w) => w.included).length;
    const tradeCount = stats.data?.summary.totalTrades;

    return createPortal(
        <div className="ov-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div className="ov-modal" role="dialog" aria-modal="true" aria-labelledby="ov-title">
                <header className="ov-head">
                    <div>
                        <h2 id="ov-title">Overall · Semua Wallet</h2>
                        <div className="ov-head-sub">
                            Gabungan trade closed dari Trade Journal {includedCount || "–"} wallet · wallet Demo tidak dihitung
                        </div>
                    </div>
                    <div className="ov-seg ov-push" role="group" aria-label="Periode">
                        {RANGES.map((r) => (
                            <button key={r} type="button" className={range === r ? "active" : ""} aria-pressed={range === r}
                                    onClick={() => setRange(r)}>{r}</button>
                        ))}
                    </div>
                    <button ref={closeRef} type="button" className="ov-close" aria-label="Tutup" onClick={onClose}>
                        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                            <path d="M2 2 L12 12 M12 2 L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                    </button>
                </header>

                <div className="ov-chips" role="group" aria-label="Wallet yang dihitung">
                    <span className="ov-chips-label">Wallet</span>
                    {wallets.map((w) => {
                        const disabled = w.simulated || Boolean(w.note);
                        const on = !disabled && isOn(w.index);
                        return (
                            <button key={w.index} type="button" className={`ov-chip ${on ? "on" : ""}`} aria-pressed={on}
                                    disabled={disabled} title={w.note ?? (on ? "Klik untuk keluarkan dari perhitungan" : "Klik untuk ikut dihitung")}
                                    onClick={() => toggleWallet(w.index)}>
                                <span className="ov-dot" style={{ background: walletColor(w.index).fg }} />
                                {w.label}
                                <span className="ov-chip-n">{w.simulated ? "DEMO" : w.summary?.totalTrades ?? "—"}</span>
                            </button>
                        );
                    })}
                    <span className="ov-chips-hint">Klik chip untuk keluarkan / masukkan wallet</span>
                </div>

                <div className="ov-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={tab === "summary"} className={tab === "summary" ? "active" : ""}
                            onClick={() => setTab("summary")}>Ringkasan</button>
                    <button type="button" role="tab" aria-selected={tab === "trades"} className={tab === "trades" ? "active" : ""}
                            onClick={() => setTab("trades")}>
                        Semua trade {tradeCount !== undefined && <span className="ov-count">{tradeCount}</span>}
                    </button>
                    {(tab === "summary" ? statsLoading : tradesLoading) && <span className="ov-loading" aria-live="polite">Memuat…</span>}
                </div>

                {tab === "summary" && (
                    stats.error && !statsLoading ? <div className="ov-alert" role="alert">{stats.error}</div>
                        : stats.data ? <OverallSummary stats={stats.data} onOpenWalletJournal={onOpenWalletJournal} />
                            : <div className="ov-body"><div className="ov-skeleton" /></div>
                )}
                {tab === "trades" && (
                    trades.error && !tradesLoading ? <div className="ov-alert" role="alert">{trades.error}</div>
                        : trades.key === "" ? <div className="ov-body"><div className="ov-skeleton" /></div>
                            : <OverallTrades trades={trades.data} onOpenWalletJournal={onOpenWalletJournal} />
                )}
            </div>
        </div>,
        document.body,
    );
}

export default OverallStatsModal;
