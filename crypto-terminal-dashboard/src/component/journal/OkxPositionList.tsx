import { useEffect, useMemo, useState } from "react";
import { journalApi } from "../../services/journalApi";
import type { JournalTrade, OkxPositionCandidate } from "../../services/journalTypes";
import { fmtDateTime, fmtNum, fmtPrice, fmtUsd, pnlClass } from "./journalFormat";
import { matchScore, normSymbol, type MatchInfo } from "./okxMatch";

interface Props {
    /**
     * create: picking a position to journal — positions already in the journal are hidden by default.
     * link:   picking the OKX position a manual trade belongs to — ranked by similarity to `reference`.
     */
    mode: "create" | "link";
    reference?: JournalTrade;
    selectedId?: string | null;
    onSelect: (c: OkxPositionCandidate) => void;
}

const FIRST_PAGES = 3;
const MAX_PAGES = 10;

/** Closed positions from OKX positions-history, selectable as a list. */
function OkxPositionList({ mode, reference, selectedId, onSelect }: Props) {
    const [pages, setPages] = useState(FIRST_PAGES);
    const [search, setSearch] = useState("");
    const [showJournaled, setShowJournaled] = useState(mode === "link");

    // Same "key" pattern as JournalPage: loading is derived, never set inside the effect.
    const requestKey = String(pages);
    const [result, setResult] = useState<{ key: string; items: OkxPositionCandidate[]; error: string | null }>(
        { key: "", items: [], error: null });
    const loading = result.key !== requestKey;

    useEffect(() => {
        let cancelled = false;
        journalApi.listOkxPositions(Number(requestKey))
            .then((items) => { if (!cancelled) setResult({ key: requestKey, items, error: null }); })
            .catch((err: unknown) => {
                if (cancelled) return;
                setResult((prev) => ({
                    ...prev,
                    key: requestKey,
                    error: err instanceof Error ? err.message : "Gagal memuat riwayat OKX.",
                }));
            });
        return () => {
            cancelled = true;
        };
    }, [requestKey]);

    const rows = useMemo(() => {
        const q = normSymbol(search);
        const list: { c: OkxPositionCandidate; m: MatchInfo | null }[] = result.items
            .filter((c) => showJournaled || !c.inJournal)
            .filter((c) => !q || normSymbol(c.symbol).includes(q))
            .map((c) => ({ c, m: reference ? matchScore(reference, c) : null }));
        if (reference) {
            list.sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0)
                || new Date(b.c.closedAt).getTime() - new Date(a.c.closedAt).getTime());
        }
        return list;
    }, [result.items, search, showJournaled, reference]);

    const hiddenJournaled = showJournaled ? 0 : result.items.filter((c) => c.inJournal).length;

    return (
        <div className="okx-picker">
            <div className="okx-picker-bar">
                <input className="okx-picker-search" value={search} onChange={(e) => setSearch(e.target.value)}
                       placeholder="Cari pair… (BTC, ETH)" aria-label="Cari pair" />
                {mode === "create" && (
                    <label className="okx-picker-check">
                        <input type="checkbox" checked={showJournaled} onChange={(e) => setShowJournaled(e.target.checked)} />
                        Tampilkan yang sudah di journal
                    </label>
                )}
                {loading && <span className="j-muted">Memuat dari OKX…</span>}
            </div>

            {result.error && !loading && <div className="j-alert" role="alert">{result.error}</div>}

            <div className="okx-picker-list" role="listbox" aria-label="Posisi closed di OKX">
                {!loading && !result.error && rows.length === 0 && (
                    <div className="okx-picker-empty">
                        {result.items.length === 0
                            ? "Tidak ada posisi closed di riwayat OKX wallet ini."
                            : "Tidak ada posisi yang cocok dengan filter."}
                    </div>
                )}
                {rows.map(({ c, m }) => {
                    const selected = c.externalId === selectedId;
                    return (
                        <button key={c.externalId} type="button" role="option" aria-selected={selected}
                                className={`okx-pos ${selected ? "selected" : ""}`} onClick={() => onSelect(c)}>
                            <span className="okx-pos-main">
                                <span className="okx-pos-sym">{c.symbol}</span>
                                <span className={`j-side ${c.side.toLowerCase()}`}>{c.side === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>
                                {m?.likely && <span className="okx-badge match">Cocok</span>}
                                {c.inJournal && <span className="okx-badge">Sudah di journal</span>}
                                {c.tags.map((t) => <span key={t} className="okx-badge warn">{t}</span>)}
                            </span>
                            <span className="okx-pos-sub">
                                {fmtDateTime(c.openedAt)} → {fmtDateTime(c.closedAt)} · {fmtPrice(c.entryPrice)} → {fmtPrice(c.exitPrice)}
                                {" · "}{fmtNum(c.size, 6)}{c.leverage ? ` · ${fmtNum(c.leverage)}x` : ""}
                            </span>
                            <span className={`okx-pos-pnl ${pnlClass(c.realizedPnl)}`}>{fmtUsd(c.realizedPnl, { sign: true })}</span>
                        </button>
                    );
                })}
            </div>

            <div className="okx-picker-foot">
                <span className="j-muted">
                    {hiddenJournaled > 0 && `${hiddenJournaled} posisi yang sudah di journal disembunyikan · `}
                    OKX hanya menyimpan riwayat posisi ±3 bulan.
                </span>
                {pages < MAX_PAGES && !loading && !result.error && (
                    <button type="button" className="j-link" onClick={() => setPages(MAX_PAGES)}>Muat lebih lama</button>
                )}
            </div>
        </div>
    );
}

export default OkxPositionList;
