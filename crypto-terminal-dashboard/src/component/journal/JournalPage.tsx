import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { setPairFilter } from "../../store/slices/PairFilterSlice";
import { toPair } from "../../utils/pair";
import Navbar from "../navbar/NavBar";
import JournalStatsView from "./JournalStatsView";
import JournalTradeTable from "./JournalTradeTable";
import JournalTradeForm from "./JournalTradeForm";
import PlanVsActualView from "./PlanVsActualView";
import LinkOkxDialog from "./LinkOkxDialog";
import TradingJourney from "../trading-journey/TradingJourney";
import { fetchExcludedTrades } from "../../store/slices/ExcludedTradesSlice";
import { RANGES, rangeStart, type RangeKey } from "./journalFormat";
import { journalApi, JournalApiError } from "../../services/journalApi";
import type {
    JournalFilters,
    JournalMeta,
    JournalStats,
    JournalTrade,
    JournalTradeInput,
    OkxJournalInput,
    OkxPositionCandidate,
    TradeSide,
    TradeStatus,
} from "../../services/journalTypes";
import "../../style/MyPortfolio.scss";
import "../../style/Journal.scss";


const EMPTY_META: JournalMeta = { symbols: [], setups: [], tags: [], emotions: [], timeframes: [], legacyNotesPending: 0 };

type Toast = { kind: "ok" | "err"; text: string } | null;

/**
 * Trade journal page (#/journal): manual trade log + OKX import + statistics.
 * All data comes from porto-tracker `/api/trade-journal/**`.
 */
function JournalPage() {
    const [view, setView] = useState<"stats" | "trades" | "plan">("stats");
    const [range, setRange] = useState<RangeKey>("30D");
    // The pair filter is shared with the navbar search (global PairFilterSlice).
    const dispatch = useDispatch<AppDispatch>();
    const symbol = useSelector((s: RootState) => s.pairFilter.pair) ?? "";
    const setSymbol = (v: string) => dispatch(setPairFilter(v || null));
    const [side, setSide] = useState<TradeSide | "">("");
    const [status, setStatus] = useState<TradeStatus | "">("");
    const [setup, setSetup] = useState("");
    const [tag, setTag] = useState("");

    const [meta, setMeta] = useState<JournalMeta>(EMPTY_META);
    const [importing, setImporting] = useState(false);
    const [toast, setToast] = useState<Toast>(null);
    const [editing, setEditing] = useState<JournalTrade | null | undefined>(undefined); // undefined = closed
    /** Manual trade being tied to an OKX position ("Tautkan ke OKX"). */
    const [linking, setLinking] = useState<JournalTrade | null>(null);
    /** Bumped after every mutation to force a refetch with the same filters. */
    const [reloadNonce, setReloadNonce] = useState(0);

    const filters: JournalFilters = useMemo(() => ({
        from: rangeStart(range),
        symbol: symbol || undefined,
        side: side || undefined,
        setup: setup || undefined,
        tag: tag || undefined,
    }), [range, symbol, side, setup, tag]);

    // The key identifies "what should be on screen". Loading is derived from
    // whether the last completed response matches it — no setState-in-effect,
    // and a slow, superseded response can never overwrite a newer one.
    const requestKey = JSON.stringify({ filters, status, reloadNonce });
    const [result, setResult] = useState<{
        key: string;
        trades: JournalTrade[];
        stats: JournalStats | null;
        error: string | null;
    }>({ key: "", trades: [], stats: null, error: null });
    const loading = result.key !== requestKey;
    const { trades, stats, error: loadError } = result;

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            journalApi.listTrades({ ...filters, status: status || undefined }),
            journalApi.getStats(filters),
            journalApi.getMeta(),
        ])
            .then(([t, s, m]) => {
                if (cancelled) return;
                setMeta(m);
                setResult({ key: requestKey, trades: t, stats: s, error: null });
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setResult((prev) => ({
                    ...prev,
                    key: requestKey,
                    error: err instanceof Error ? err.message : "Gagal memuat journal.",
                }));
            });
        return () => {
            cancelled = true;
        };
    }, [filters, status, requestKey]);

    const reload = () => setReloadNonce((n) => n + 1);

    useEffect(() => {
        if (!toast) return;
        const id = setTimeout(() => setToast(null), 4000);
        return () => clearTimeout(id);
    }, [toast]);

    const handleSubmit = async (input: JournalTradeInput) => {
        if (editing) await journalApi.updateTrade(editing.id, input);
        else await journalApi.createTrade(input);
        setEditing(undefined);
        setToast({ kind: "ok", text: editing ? "Trade diperbarui." : "Trade tersimpan." });
        reload();
    };

    const handleSubmitOkx = async (input: OkxJournalInput) => {
        const saved = await journalApi.createFromOkx(input);
        setEditing(undefined);
        setToast({ kind: "ok", text: `Trade ${saved.symbol} dari OKX tersimpan & tertaut — tidak akan dobel saat Import OKX.` });
        reload();
    };

    const handleLink = async (c: OkxPositionCandidate) => {
        if (!linking) return;
        const result = await journalApi.linkOkx(linking.id, c.externalId);
        setLinking(null);
        setToast({
            kind: "ok",
            text: result.id !== linking.id
                ? `Digabung ke trade OKX yang sudah ada (${result.symbol}); entri manual dihapus supaya tidak dobel.`
                : `Trade ${result.symbol} ditautkan ke OKX — angka diperbarui dari OKX, catatan tetap.`,
        });
        reload();
    };

    const handleToggleExcluded = async (t: JournalTrade) => {
        try {
            const r = await journalApi.setExcluded(t.id, !t.excluded);
            setToast({
                kind: "ok",
                text: r.excluded
                    ? `${t.symbol} diabaikan — tidak dihitung di statistik.`
                    : `${t.symbol} dihitung lagi di statistik.`,
            });
            reload();
            void dispatch(fetchExcludedTrades()); // keep the Terminal's hidden list in sync
        } catch (err) {
            setToast({ kind: "err", text: err instanceof Error ? err.message : "Gagal mengubah status abaikan." });
        }
    };

    const handleDelete = async (t: JournalTrade) => {
        try {
            await journalApi.deleteTrade(t.id);
            setToast({ kind: "ok", text: `Trade ${t.symbol} dihapus.` });
            reload();
        } catch (err) {
            setToast({ kind: "err", text: err instanceof Error ? err.message : "Gagal menghapus trade." });
        }
    };

    const handleImport = async () => {
        setImporting(true);
        try {
            const r = await journalApi.importOkx();
            const merged = r.legacyNotesMerged > 0 ? ` ${r.legacyNotesMerged} catatan lama dipindahkan.` : "";
            setToast({
                kind: "ok",
                text: (r.imported > 0
                    ? `Import OKX: ${r.imported} trade baru (${r.alreadyImported} sudah ada, ${r.skipped} dilewati).`
                    : `Tidak ada trade baru dari OKX (${r.alreadyImported} sudah ada).`) + merged,
            });
            reload();
        } catch (err) {
            const msg = err instanceof JournalApiError ? err.message : "Import OKX gagal.";
            setToast({ kind: "err", text: msg });
        } finally {
            setImporting(false);
        }
    };

    // Journal symbols may be typed as "BTCUSDT" / "BTC/USDT"; list each pair once, canonical form.
    const pairOptions = Array.from(new Set([...meta.symbols.map((s) => toPair(s) ?? s), ...(symbol ? [symbol] : [])])).sort();

    const hasFilters = Boolean(symbol || side || status || setup || tag);
    const clearFilters = () => {
        setSymbol("");
        setSide("");
        setStatus("");
        setSetup("");
        setTag("");
    };

    return (
        <>
            <Navbar />
            <main className="journal">
                <header className="j-toolbar">
                    <div className="j-title">
                        <h1>Trade Journal</h1>
                        <span className="j-subtitle">Catat setiap trade, review, dan lihat polanya.</span>
                    </div>
                    <div className="j-toolbar-actions">
                        <button type="button" className="j-btn ghost" onClick={handleImport} disabled={importing}
                                title="Tarik posisi closed dari OKX (positions-history)">
                            {importing ? "Mengimpor…" : "⇣ Import OKX"}
                        </button>
                        <button type="button" className="j-btn primary" onClick={() => setEditing(null)}>+ Catat Trade</button>
                    </div>
                </header>

                <div className="j-filters" role="toolbar" aria-label="Filter journal">
                    <div className="j-seg" role="group" aria-label="Periode">
                        {RANGES.map((r) => (
                            <button key={r} type="button" className={range === r ? "active" : ""} onClick={() => setRange(r)}>{r}</button>
                        ))}
                    </div>
                    <select value={symbol} onChange={(e) => setSymbol(e.target.value)} aria-label="Pair">
                        <option value="">Semua pair</option>
                        {pairOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <select value={side} onChange={(e) => setSide(e.target.value as TradeSide | "")} aria-label="Side">
                        <option value="">Long &amp; Short</option>
                        <option value="LONG">Long</option>
                        <option value="SHORT">Short</option>
                    </select>
                    <select value={setup} onChange={(e) => setSetup(e.target.value)} aria-label="Setup">
                        <option value="">Semua setup</option>
                        {meta.setups.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag">
                        <option value="">Semua tag</option>
                        {meta.tags.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    {view === "trades" && (
                        <select value={status} onChange={(e) => setStatus(e.target.value as TradeStatus | "")} aria-label="Status">
                            <option value="">Open &amp; Closed</option>
                            <option value="OPEN">Open</option>
                            <option value="CLOSED">Closed</option>
                        </select>
                    )}
                    {hasFilters && <button type="button" className="j-link" onClick={clearFilters}>Reset filter</button>}
                    {loading && <span className="j-muted j-loading" aria-live="polite">Memuat…</span>}
                </div>

                <div className="j-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={view === "stats"} className={view === "stats" ? "active" : ""}
                            onClick={() => setView("stats")}>Statistik</button>
                    <button type="button" role="tab" aria-selected={view === "trades"} className={view === "trades" ? "active" : ""}
                            onClick={() => setView("trades")}>
                        Daftar trade <span className="j-count">{trades.length}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={view === "plan"} className={view === "plan" ? "active" : ""}
                            onClick={() => setView("plan")}>Rencana vs Aktual</button>
                </div>

                {meta.legacyNotesPending > 0 && (
                    <div className="j-banner" role="status">
                        <span>
                            Ada <b>{meta.legacyNotesPending}</b> catatan lama dari Trading History yang belum dipindah ke journal.
                            Klik <b>Import OKX</b> untuk memindahkannya.
                        </span>
                        <button type="button" className="j-btn xs" onClick={handleImport} disabled={importing}>
                            {importing ? "Mengimpor…" : "Pindahkan sekarang"}
                        </button>
                    </div>
                )}

                {loadError && (
                    <div className="j-alert" role="alert">
                        {loadError} <button type="button" className="j-link" onClick={reload}>Coba lagi</button>
                    </div>
                )}

                {view === "stats" && <JournalStatsView stats={stats} loading={loading} />}
                {view === "plan" && <PlanVsActualView filters={filters} reloadNonce={reloadNonce} onShowTrades={() => setView("trades")} />}
                {view === "trades" && <JournalTradeTable trades={trades} loading={loading} onEdit={(t) => setEditing(t)}
                                         onLink={(t) => setLinking(t)} onToggleExcluded={handleToggleExcluded}
                                         onDelete={handleDelete} />}

                <TradingJourney />
            </main>

            {editing !== undefined && (
                <JournalTradeForm trade={editing} meta={meta} onSubmit={handleSubmit} onSubmitOkx={handleSubmitOkx}
                                  onClose={() => setEditing(undefined)} />
            )}

            {linking && (
                <LinkOkxDialog trade={linking} onConfirm={handleLink} onClose={() => setLinking(null)} />
            )}

            {toast && (
                <div className={`j-toast ${toast.kind}`} role="status">{toast.text}</div>
            )}
        </>
    );
}

export default JournalPage;
