import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { type AppDispatch, type RootState } from "../../store";
import { journalApi } from "../../services/journalApi";
import { getWalletIndex } from "../../services/walletState";
import { setExcludedIds } from "../../store/slices/ExcludedTradesSlice";
import { useIgnoredTrades } from "../../hooks/useIgnoredTrades";
import "../../style/TradingHistoryList.scss";
import renderCoinSvg from '../render-coin/RenderCoin';
import { api } from "../../services/apiClient";
import ShareCard, { type ShareCardData } from "../share-card/ShareCard";
import PairFilterChip from "../pair-search/PairFilterChip";
import { matchesPair } from "../../utils/pair";

interface RealizedEventsState {
    loading: boolean;
    error?: string;
    items: Record<string, any>[];
}

interface JournalState {
    loading: boolean;
    saving?: boolean;
    error?: string;
    note: string;
    tags: string[];
    dirty?: boolean;
    savedAt?: number;
}


const formatUsd = (v: number, d = 2) => '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const formatPrc = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDuration = (m: number) => {
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return h > 23 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${m % 60}m`;
};

const formatDateTime = (ts: string | number) => {
    return new Date(typeof ts === 'string' ? parseInt(ts) : ts).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

// OKX order IDs are usually 18-19 digits — truncated in the middle so they
// stay readable as a visual reference without wrapping/widening the card.
// The adjacent copy button provides the full value.
const truncateMiddle = (s: string, front = 6, back = 4) =>
    s.length <= front + back + 1 ? s : `${s.slice(0, front)}…${s.slice(-back)}`;

// Shared by the journal-save / journal-fetch / realized-events fetches below,
// which each need to turn a thrown value into a user-facing message.
const errorMessage = (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback;

// OKX bill subType codes (account/bills-archive, type=2 "Trade"): 1 Buy, 2 Sell,
// 3 Open long, 4 Open short, 5 Close long, 6 Close short.
const SUBTYPE_LABEL: Record<string, string> = {
    "1": "Buy",
    "2": "Sell",
    "3": "Open Long",
    "4": "Open Short",
    "5": "Close Long",
    "6": "Close Short",
};

const subTypeInfo = (subType: string | undefined) => {
    const label = (subType && SUBTYPE_LABEL[subType]) || "Trade";
    const isSellSide = label === "Close Short" || label === "Open Short" || label === "Sell";
    return { label, cls: isSellSide ? "sell" : "buy" };
};

function TradingHistoryList() {
    const { closedPositionsHistory } = useSelector((state: RootState) => state.ws);
    const pairFilter = useSelector((state: RootState) => state.pairFilter.pair);
    // 1. Ubah tipe state
    const [filter, setFilter] = useState<"all" | "win" | "loss" | "long" | "short">("all");
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [requestedPage, setCurrentPage] = useState<number>(1);
    const [eventsById, setEventsById] = useState<Record<string, RealizedEventsState>>({});
    const [peModal, setPeModal] = useState<{ ev: Record<string, any>; coin: string } | null>(null);
    const [shareData, setShareData] = useState<ShareCardData | null>(null);
    const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
    const [journalById, setJournalById] = useState<Record<string, JournalState>>({});
    // Text currently being typed into the "add tag" input — kept separate
    // from journalById.tags since this is the raw draft before Enter/comma commits it.
    const [tagDraftById, setTagDraftById] = useState<Record<string, string>>({});
    const itemsPerPage = 10;

    // ---- "Abaikan trade ini" (ignored trades are hidden + never counted) ----
    const dispatch = useDispatch<AppDispatch>();
    const ignored = useIgnoredTrades();
    const [showIgnored, setShowIgnored] = useState(false);
    const [candidatesOnly, setCandidatesOnly] = useState(false);
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
    const [ignoreBusy, setIgnoreBusy] = useState(false);
    const [ignoreMsg, setIgnoreMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

    const applyIgnore = async (keys: string[], excluded: boolean) => {
        if (keys.length === 0) return;
        setIgnoreBusy(true);
        setIgnoreMsg(null);
        try {
            const walletIndex = getWalletIndex();
            const r = await journalApi.setOkxExcluded(keys, excluded, walletIndex);
            dispatch(setExcludedIds({ walletIndex, ids: r.excludedIds }));
            setSelectedKeys(new Set());
            const missing = r.notFound > 0 ? ` ${r.notFound} tidak ditemukan di riwayat OKX.` : "";
            setIgnoreMsg({
                kind: r.notFound > 0 ? "err" : "ok",
                text: excluded
                    ? `${r.changed} trade diabaikan — tidak dihitung di statistik.${missing}`
                    : `${r.changed} trade dihitung lagi.`,
            });
        } catch (e: unknown) {
            setIgnoreMsg({ kind: "err", text: e instanceof Error ? e.message : "Gagal mengubah status abaikan" });
        } finally {
            setIgnoreBusy(false);
        }
    };

    const toggleSelected = (key: string) =>
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    const openPeModal = (ev: Record<string, any>, coin: string) => setPeModal({ ev, coin });
    const closePeModal = () => setPeModal(null);

    const openShareModal = (trade: (typeof mappedTrades)[number]) => {
        setShareData({
            coin: trade.coin,
            pair: `${trade.coin}/USDT`,
            side: trade.isLong ? 'LONG' : 'SHORT',
            leverage: `${trade.lev}x`,
            marginType: trade.mtype,
            status: 'CLOSED',
            pnlPct: trade.pnlPct,
            pnlUsd: `${trade.pnl > 0 ? '+' : '-'}${formatUsd(trade.pnl)}`,
            entryPrice: formatPrc(trade.entryPrice),
            exitLabel: 'Exit price',
            exitPrice: formatPrc(trade.exitPrice),
            stats: [
                { label: 'Margin', value: formatUsd(trade.modal), sensitive: true },
                { label: 'Duration', value: formatDuration(trade.dur) },
                { label: 'Fee', value: formatUsd(trade.fee), sensitive: true },
            ],
            timestamp: formatDateTime(trade.ts),
        });
    };

    const copyOrderId = (id: string) => {
        navigator.clipboard.writeText(id).catch(() => {});
        setCopiedOrderId(id);
        setTimeout(() => setCopiedOrderId(prev => (prev === id ? null : prev)), 1200);
    };

    const setJournalNote = (posId: string, note: string) =>
        setJournalById(prev => ({ ...prev, [posId]: { ...prev[posId], note, dirty: true } }));

    const addJournalTag = (posId: string) => {
        const draft = (tagDraftById[posId] || "").trim();
        if (!draft) return;
        setJournalById(prev => {
            const current = prev[posId];
            if (!current || current.tags.includes(draft)) return prev;
            return { ...prev, [posId]: { ...current, tags: [...current.tags, draft], dirty: true } };
        });
        setTagDraftById(prev => ({ ...prev, [posId]: "" }));
    };

    const removeJournalTag = (posId: string, tag: string) =>
        setJournalById(prev => {
            const current = prev[posId];
            if (!current) return prev;
            return { ...prev, [posId]: { ...current, tags: current.tags.filter(t => t !== tag), dirty: true } };
        });

    // `key` = journalKey ("<posId>:<cTime>") — OKX reuses posId across position
    // lifecycles, so posId alone would show one lifecycle's note on another.
    const saveJournal = (key: string, posId: string, cTime?: string) => {
        const current = journalById[key];
        if (!current) return;
        setJournalById(prev => ({ ...prev, [key]: { ...prev[key], saving: true, error: undefined } }));
        api.saveJournal(posId, { note: current.note, tags: current.tags }, cTime)
            .then((res) => {
                setJournalById(prev => ({
                    ...prev,
                    [key]: {
                        ...prev[key],
                        note: res?.note ?? prev[key].note,
                        tags: res?.tags ?? prev[key].tags,
                        saving: false,
                        dirty: false,
                        savedAt: Date.now(),
                    }
                }));
            })
            .catch((err: unknown) => {
                setJournalById(prev => ({
                    ...prev,
                    [key]: {
                        ...prev[posId],
                        saving: false,
                        error: errorMessage(err, "Gagal menyimpan journal")
                    }
                }));
            });
    };

    const mappedTrades = closedPositionsHistory.map((t, idx) => {
        let calculatedIsLong = t.posSide === "long";

        if (t.posSide === "short") {
            calculatedIsLong = false;
        } else if (!t.posSide || t.posSide === "net") {
            if (t.direction) {
                calculatedIsLong = t.direction === "long";
            } else {
                calculatedIsLong = t.side === "sell";
            }
        }

        const pnl = parseFloat(t.realizedPnl || t.pnl || "0");
        const fee = Math.abs(parseFloat(t.fee || "0"));
        const leverage = parseInt(t.lever || "10");
        const coinTicker = (t.instId || "BTC-USDT").split("-")[0];

        const entryPrice = parseFloat(t.openAvgPx || "0");
        const exitPrice = parseFloat(t.closeAvgPx || "0");
        const pnlRatio = parseFloat(t.pnlRatio || "0");

        let finalMargin = 0;
        if (pnlRatio !== 0) {
            finalMargin = Math.abs(pnl / pnlRatio);
        } else {
            const contracts = parseFloat(t.closeTotalPos || t.sz || "0");
            finalMargin = (contracts * entryPrice * 0.01) / leverage;
        }

        const notionalSize = finalMargin * leverage;
        const cryptoSize = entryPrice > 0 ? notionalSize / entryPrice : 0;
        const pnlPct = pnlRatio !== 0 ? pnlRatio * 100 : 0;
        const liqPrice = parseFloat(t.liqPx || "0");

        const openTime = parseInt(t.cTime || String(Date.now()));
        const closeTime = parseInt(t.uTime || String(Date.now()));
        const durationInMinutes = Math.max(Math.round((closeTime - openTime) / 60000), 1);

        const uniqueId = t.posId ? `${t.posId}-${idx}` : `trade-${coinTicker}-${closeTime}-${idx}`;

        return {
            id: uniqueId,
            // Journal key — use OKX's own posId when present (stable across
            // reloads), falling back to uniqueId otherwise.
            posId: t.posId || uniqueId,
            // OKX open time (epoch ms, as sent by OKX) — pins the exact position lifecycle.
            cTime: t.cTime ? String(t.cTime) : undefined,
            journalKey: `${t.posId || uniqueId}:${t.cTime || ""}`,
            instId: t.instId || `${coinTicker}-USDT-SWAP`,
            coin: coinTicker,
            isLong: calculatedIsLong,
            posSideText: calculatedIsLong ? "LONG" : "SHORT",
            lev: leverage,
            mtype: t.mgnMode === "isolated" ? "Isolated" : "Cross",
            modal: finalMargin,
            notional: notionalSize,
            cryptoSize: cryptoSize,
            pnl: pnl,
            fee: fee,
            pnlPct: pnlPct,
            dur: durationInMinutes,
            note: pnl > 0 ? "TP Hit" : "SL Hit",
            entryPrice,
            exitPrice,
            liqPrice,
            ts: closeTime,
            openTimeMs: openTime,
            closeTimeMs: closeTime,
            isWin: pnl > 0
        };
    });

    const toggleExpand = (trade: (typeof mappedTrades)[number]) => {
        const willExpand = expandedId !== trade.id;
        setExpandedId(willExpand ? trade.id : null);
        if (!willExpand) return;

        // Journal note/tags — fetched once per posId, same pattern as
        // eventsById below (don't re-call the API if already loaded/loading).
        if (!journalById[trade.journalKey]) {
            setJournalById(prev => ({ ...prev, [trade.journalKey]: { loading: true, note: "", tags: [] } }));
            api.getJournal(trade.posId, trade.cTime)
                .then(res => {
                    setJournalById(prev => ({
                        ...prev,
                        [trade.journalKey]: { loading: false, note: res.note || "", tags: res.tags || [] }
                    }));
                })
                .catch((err: unknown) => {
                    setJournalById(prev => ({
                        ...prev,
                        [trade.journalKey]: {
                            loading: false,
                            note: "",
                            tags: [],
                            error: errorMessage(err, "Gagal memuat journal")
                        }
                    }));
                });
        }

        // Already fetched (or currently loading) — don't call the API again.
        if (eventsById[trade.id]) return;

        setEventsById(prev => ({ ...prev, [trade.id]: { loading: true, items: [] } }));
        api.getPositionRealizedEvents(trade.instId, trade.openTimeMs, trade.closeTimeMs)
            .then(items => {
                setEventsById(prev => ({ ...prev, [trade.id]: { loading: false, items: items || [] } }));
            })
            .catch((err: unknown) => {
                setEventsById(prev => ({
                    ...prev,
                    [trade.id]: {
                        loading: false,
                        items: [],
                        error: errorMessage(err, "Gagal memuat breakdown partial close")
                    }
                }));
            });
    };

    const keyOf = (t: { posId: string; cTime?: string }) => (t.cTime ? `${t.posId}:${t.cTime}` : null);
    const isIgnored = (t: { posId: string; cTime?: string }) => {
        const k = keyOf(t);
        return k !== null && ignored.has(k);
    };
    /** Likely a test / fee-only trade: very short, or the move was right but fees made it a loss. */
    const candidateReason = (t: { dur: number; pnl: number; fee: number }) =>
        t.pnl < 0 && t.pnl + t.fee > 0 ? "kalah karena fee" : t.dur <= 5 ? "≤ 5 menit" : null;
    const ignoredCount = mappedTrades.filter(t => matchesPair(t.instId, pairFilter) && isIgnored(t)).length;

    const filteredTrades = mappedTrades.filter(t => {
        if (!matchesPair(t.instId, pairFilter)) return false;
        if (isIgnored(t) && !showIgnored) return false;
        if (candidatesOnly && (isIgnored(t) || !candidateReason(t))) return false;
        if (filter === "win") return t.pnl > 0;
        if (filter === "loss") return t.pnl <= 0;
        if (filter === "long") return t.isLong === true;
        if (filter === "short") return t.isLong === false;
        return true;
    });

    // Stats never include ignored trades, even while they are shown.
    const countedTrades = filteredTrades.filter(t => !isIgnored(t));
    const totalPnl = countedTrades.reduce((s, t) => s + t.pnl, 0);
    const winsCount = countedTrades.filter(t => t.pnl > 0).length;
    const winRate = countedTrades.length ? (winsCount / countedTrades.length) * 100 : 0;
    const pnlArray = countedTrades.map(t => t.pnl);
    const selectableKeys = candidatesOnly
        ? filteredTrades.map(keyOf).filter((k): k is string => k !== null && !ignored.has(k))
        : [];
    const bestTrade = pnlArray.length ? Math.max(...pnlArray) : 0;
    const worstTrade = pnlArray.length ? Math.min(...pnlArray) : 0;

    const totalItems = filteredTrades.length;
    const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
    // The navbar pair filter can shrink the list under the current page — clamp instead of resetting in an effect.
    const currentPage = Math.min(requestedPage, totalPages);
    const indexOfLastItem = currentPage * itemsPerPage;
    const indexOfFirstItem = indexOfLastItem - itemsPerPage;
    const currentItems = filteredTrades.slice(indexOfFirstItem, indexOfLastItem);

    const handleFilterChange = (newFilter: "all" | "win" | "loss" | "long" | "short") => {
        setFilter(newFilter);
        setCurrentPage(1);
        setExpandedId(null);
    };

    return (
        <div className="trading-history-card">
            <h2 className="sr-only">Trading History List</h2>

            <div className="header">
                <div className="htitle-wrap">
                    <span className="card-title" style={{ marginBottom: 0 }}>Trading History</span>
                    <span className="live-dot"></span>
                    <span className="live-lbl">Live · OKX</span>
                    <PairFilterChip />
                </div>
                <div className="filters">
                    <button className={`fb ${filter === 'all' ? 'on' : ''}`} onClick={() => handleFilterChange('all')}>All</button>
                    <div style={{ margin: '0 8px', borderLeft: '1px solid #333', height: '16px' }} /> {/* Separator */}
                    <button className={`fb ${filter === 'win' ? 'on' : ''}`} onClick={() => handleFilterChange('win')}>Profit</button>
                    <button className={`fb ${filter === 'loss' ? 'on' : ''}`} onClick={() => handleFilterChange('loss')}>Loss</button>
                    <div style={{ margin: '0 8px', borderLeft: '1px solid #333', height: '16px' }} /> {/* Separator */}
                    <button className={`fb ${filter === 'long' ? 'on' : ''}`} onClick={() => handleFilterChange('long')}>Long</button>
                    <button className={`fb ${filter === 'short' ? 'on' : ''}`} onClick={() => handleFilterChange('short')}>Short</button>
                    <div style={{ margin: '0 8px', borderLeft: '1px solid #333', height: '16px' }} /> {/* Separator */}
                    <button className={`fb ${candidatesOnly ? 'on' : ''}`} aria-pressed={candidatesOnly}
                            title="Trade ≤ 5 menit atau yang kalah karena fee — kemungkinan trade test"
                            onClick={() => { setCandidatesOnly(v => !v); setSelectedKeys(new Set()); setCurrentPage(1); }}>
                        Kandidat test
                    </button>
                    {ignoredCount > 0 && (
                        <button className={`fb ${showIgnored ? 'on' : ''}`} aria-pressed={showIgnored}
                                onClick={() => { setShowIgnored(v => !v); setCurrentPage(1); }}>
                            Diabaikan ({ignoredCount})
                        </button>
                    )}
                </div>
            </div>

            {(candidatesOnly || ignoreMsg) && (
                <div className="ignore-bar">
                    {candidatesOnly && (
                        <>
                            <span className="ignore-bar-info">
                                {selectableKeys.length === 0
                                    ? "Tidak ada kandidat trade test (≤ 5 menit / kalah karena fee)."
                                    : `${selectableKeys.length} kandidat · centang trade test, lalu abaikan. Tidak ada yang disembunyikan otomatis.`}
                            </span>
                            {selectableKeys.length > 0 && (
                                <button type="button" className="ignore-bar-btn ghost"
                                        onClick={() => setSelectedKeys(selectedKeys.size === selectableKeys.length ? new Set() : new Set(selectableKeys))}>
                                    {selectedKeys.size === selectableKeys.length ? "Batal pilih" : "Pilih semua"}
                                </button>
                            )}
                            <button type="button" className="ignore-bar-btn" disabled={ignoreBusy || selectedKeys.size === 0}
                                    onClick={() => { void applyIgnore([...selectedKeys], true); }}>
                                {ignoreBusy ? "Memproses…" : `Abaikan yang dipilih (${selectedKeys.size})`}
                            </button>
                        </>
                    )}
                    {ignoreMsg && (
                        <span className={`ignore-bar-msg ${ignoreMsg.kind}`} role={ignoreMsg.kind === "err" ? "alert" : "status"}>
                            {ignoreMsg.text}
                            <button type="button" aria-label="Tutup pesan" onClick={() => setIgnoreMsg(null)}>×</button>
                        </span>
                    )}
                </div>
            )}

            <div className="stats-row">
                <div className="sbox">
                    <div className="slbl">Total PnL</div>
                    <div className={`sval ${totalPnl >= 0 ? 'g' : 'r'}`}>
                        {totalPnl >= 0 ? '+' : '-'}{formatUsd(totalPnl)}
                    </div>
                </div>
                <div className="sbox">
                    <div className="slbl">Win rate</div>
                    <div className="sval">
                        {winRate.toFixed(1)}% <span style={{ fontSize: '10px', fontWeight: 400, color: 'var(--text3)' }}>{winsCount}/{countedTrades.length}</span>
                    </div>
                </div>
                <div className="sbox">
                    <div className="slbl">Best trade</div>
                    <div className="sval g">+{formatUsd(bestTrade)}</div>
                </div>
                <div className="sbox">
                    <div className="slbl">Worst trade</div>
                    <div className="sval r">-{formatUsd(worstTrade)}</div>
                </div>
            </div>

            {/* 8 columns total, kept in sync with each row's grid below */}
            <div className="col-head">
                <div></div> {/* icon spacer */}
                <div className="ch" style={{ textAlign: "left" }}>Pair</div>
                <div className="ch" style={{ textAlign: "center" }}>SIDE</div> {/* centered to line up with the badge */}
                <div className="ch" style={{ textAlign: "right" }}>PNL</div>
                <div className="ch" style={{ textAlign: "right" }}>MARGIN</div>
                <div className="ch" style={{ textAlign: "right" }}>DURATION</div>
                <div></div> {/* share spacer */}
                <div></div> {/* chevron spacer */}
            </div>

            <div className="list-container">
                {currentItems.length === 0 ? (
                    <div className="empty">No trades found</div>
                ) : (
                    currentItems.map((t) => {
                        const isExpanded = expandedId === t.id;
                        const netPnl = t.pnl - t.fee;
                        const journal = journalById[t.journalKey];
                        const tagDraft = tagDraftById[t.journalKey] || "";
                        // Bar caps out at 100% PnL; lower this for a more sensitive bar.
                        const MAX_PNL_PCT = 100;

                        const barW = Math.min((Math.abs(t.pnlPct) / MAX_PNL_PCT) * 100, 100).toFixed(1);
                        const barColor = t.pnl > 0 ? 'var(--green)' : 'var(--red)';
                        const ignoreKey = keyOf(t);
                        const tradeIgnored = isIgnored(t);
                        const reason = candidateReason(t);

                        return (
                            <div className={`trade-wrap ${isExpanded ? 'expanded' : ''} ${tradeIgnored ? 'ignored' : ''} ${candidatesOnly && ignoreKey && !tradeIgnored ? 'selectable' : ''}`} key={t.id}>
                                {candidatesOnly && ignoreKey && !tradeIgnored && (
                                    <input type="checkbox" className="ignore-check" checked={selectedKeys.has(ignoreKey)}
                                           aria-label={`Pilih ${t.coin}/USDT untuk diabaikan`}
                                           onChange={() => toggleSelected(ignoreKey)} />
                                )}
                                <div className="trade-row" onClick={() => toggleExpand(t)}>
                                    <div className="coin-wrap">
                                        {/* MENJADI INI: */}
                                        {renderCoinSvg(t.coin, 36)}                                 
                                    </div>

                                    <div className="pair-col">
                                        <span className="pair-name">{t.coin}/USDT</span>
                                        <div className="pair-sub">
                                            <span className={`pill ${t.mtype === 'Cross' ? 'p-cross' : 'p-iso'}`}>{t.mtype}</span>
                                            <span className="pill p-lev">{t.lev}x</span>
                                            {tradeIgnored && <span className="pill p-ignored">DIABAIKAN</span>}
                                            {candidatesOnly && reason && !tradeIgnored && <span className="pill p-cand">{reason}</span>}
                                        </div>
                                    </div>

                                    <div className="side-col">
                                        <span className={`pill p-side ${t.isLong ? 'lng' : 'sht'}`}>
                                            {t.posSideText}
                                        </span>
                                    </div>

                                    <div className="pnl-cell">
                                        <span className={`pv ${t.pnl > 0 ? 'g' : 'r'}`}>
                                            {t.pnl > 0 ? '+' : '-'}{formatUsd(t.pnl)}
                                        </span>
                                        <span className={`pp ${t.pnl > 0 ? 'g' : 'r'}`}>
                                            {t.pnl > 0 ? '+' : '-'}{Math.abs(t.pnlPct).toFixed(2)}%
                                        </span>
                                    </div>

                                    <div className="modal-cell">{formatUsd(t.modal, 2)}</div>

                                    <div style={{ textAlign: "right", fontSize: "11px", color: "var(--text3)" }}>
                                        {formatDuration(t.dur)}
                                    </div>

                                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
                                        <button
                                            type="button"
                                            className="share-trigger-btn"
                                            aria-label="Share trade ini"
                                            title="Share"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openShareModal(t);
                                            }}
                                        >
                                            ⤴
                                        </button>
                                    </div>

                                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
                                        <span className={`chev ${isExpanded ? 'open' : ''}`}>
                                            {isExpanded ? '▲' : '▼'}
                                        </span>
                                    </div>
                                </div>

                                <div className={`detail-panel ${isExpanded ? 'show' : ''}`}>
                                    <div className="ignore-row">
                                        <span>
                                            {tradeIgnored
                                                ? "Trade ini diabaikan — tidak dihitung di win rate, PnL & statistik."
                                                : "Trade test / salah klik? Abaikan supaya tidak dihitung di statistik (data OKX tetap utuh)."}
                                        </span>
                                        <button type="button" className={`ignore-bar-btn ${tradeIgnored ? 'ghost' : ''}`}
                                                disabled={ignoreBusy || !ignoreKey}
                                                title={ignoreKey ? undefined : "Trade ini tidak punya ID posisi OKX"}
                                                onClick={() => { if (ignoreKey) void applyIgnore([ignoreKey], !tradeIgnored); }}>
                                            {tradeIgnored ? "Batalkan abaikan" : "Abaikan trade ini"}
                                        </button>
                                    </div>

                                    <div className="entry-exit">
                                        <div className="ee-box">
                                            <div className="ee-lbl">Entry price</div>
                                            <div className="ee-val">{formatPrc(t.entryPrice)}</div>
                                        </div>
                                        <div className="ee-arrow">→</div>
                                        <div className="ee-box">
                                            <div className="ee-lbl">Exit price</div>
                                            <div className="ee-val">{formatPrc(t.exitPrice)}</div>
                                        </div>
                                    </div>

                                    <div className="dp-grid">
                                        <div className="dp-item">
                                            <div className="dp-lbl">Realized PnL</div>
                                            <div className={`dp-val ${t.pnl > 0 ? 'g' : 'r'}`}>
                                                {t.pnl > 0 ? '+' : '-'}{formatUsd(t.pnl)}
                                            </div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Net PnL</div>
                                            <div className={`dp-val ${netPnl >= 0 ? 'g' : 'r'}`}>
                                                {netPnl >= 0 ? '+' : '-'}{formatUsd(netPnl)}
                                            </div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">ROE</div>
                                            <div className={`dp-val ${t.pnl > 0 ? 'g' : 'r'}`}>
                                                {t.pnl > 0 ? '+' : ''}{t.pnlPct.toFixed(2)}%
                                            </div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Modal (margin)</div>
                                            <div className="dp-val b">{formatUsd(t.modal)}</div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Notional size</div>
                                            <div className="dp-val">{formatUsd(t.notional, 2)}</div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Liq. price</div>
                                            <div className="dp-val a">{t.liqPrice > 0 ? formatPrc(t.liqPrice) : '—'}</div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Trading fee</div>
                                            <div className="dp-val r">-{formatUsd(t.fee)}</div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Leverage</div>
                                            <div className="dp-val">{t.lev}x</div>
                                        </div>
                                        <div className="dp-item">
                                            <div className="dp-lbl">Margin type</div>
                                            <div className={`dp-val ${t.mtype === 'Cross' ? 'b' : 'a'}`}>{t.mtype}</div>
                                        </div>
                                    </div>

                                    <div className="pnl-bar-wrap">
                                        <div className="pnl-bar-lbl">
                                            <span>{t.pnl > 0 ? 'Profit' : 'Loss'} strength</span>
                                            <span>{Math.abs(t.pnlPct).toFixed(2)}%</span>
                                        </div>
                                        <div className="pnl-bar-track">
                                            <div className="pnl-bar-fill" style={{ width: `${barW}%`, background: barColor }}></div>
                                        </div>
                                    </div>

                                    <div className="partial-events-wrap">
                                        <div className="pe-header">
                                            <span className="pe-header-title">Order History</span>
                                            <div className="pe-header-right">
                                                {eventsById[t.id] && !eventsById[t.id].loading && !eventsById[t.id].error && (
                                                    <span className="pe-header-count">
                                                        {eventsById[t.id].items.length} order{eventsById[t.id].items.length === 1 ? "" : "s"}
                                                    </span>
                                                )}
                                                {/* Panah geser manual — alternatif buat scrollbar bawaan browser
                                                    yang keliatan kasar. Aman diklik kapan pun: kalau timeline-nya
                                                    kebetulan belum overflow (order dikit), scrollBy cuma nggak
                                                    ngapa-ngapain, gak ada efek buruk. */}
                                                {eventsById[t.id] && !eventsById[t.id].loading && !eventsById[t.id].error && eventsById[t.id].items.length > 0 && (
                                                    <div className="pe-tl-nav">
                                                        <button
                                                            type="button"
                                                            className="pe-tl-nav-btn"
                                                            aria-label="Geser order history ke kiri"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                const scrollEl = e.currentTarget
                                                                    .closest(".partial-events-wrap")
                                                                    ?.querySelector(".pe-timeline-scroll") as HTMLDivElement | null;
                                                                scrollEl?.scrollBy({ left: -220, behavior: "smooth" });
                                                            }}
                                                        >
                                                            &#8249;
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="pe-tl-nav-btn"
                                                            aria-label="Geser order history ke kanan"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                const scrollEl = e.currentTarget
                                                                    .closest(".partial-events-wrap")
                                                                    ?.querySelector(".pe-timeline-scroll") as HTMLDivElement | null;
                                                                scrollEl?.scrollBy({ left: 220, behavior: "smooth" });
                                                            }}
                                                        >
                                                            &#8250;
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {!eventsById[t.id] || eventsById[t.id].loading ? (
                                            <div className="pe-empty">Memuat order history...</div>
                                        ) : eventsById[t.id].error ? (
                                            <div className="pe-empty pe-error">⚠ {eventsById[t.id].error}</div>
                                        ) : eventsById[t.id].items.length === 0 ? (
                                            <div className="pe-empty">Tidak ada order history untuk posisi ini.</div>
                                        ) : (
                                            <div className="pe-timeline-panel">
                                            <div className="pe-timeline-scroll">
                                                <div className="pe-timeline">
                                                    {/* Urut dari yang paling lama ke paling baru (kiri = masa lalu,
                                                        kanan = sekarang), soalnya data dari backend belum tentu
                                                        terurut begitu — jangan asumsikan urutan array = urutan
                                                        waktu, sort eksplisit pakai timestamp biar pasti bener
                                                        walau urutan API-nya berubah. */}
                                                    {[...eventsById[t.id].items]
                                                        .sort((a, b) => parseInt(a.ts || "0", 10) - parseInt(b.ts || "0", 10))
                                                        .map((ev, i, arr) => {
                                                        const evPnl = parseFloat(ev.pnl || "0");
                                                        const evTs = ev.ts ? parseInt(ev.ts, 10) : null;
                                                        const { cls: subCls } = subTypeInfo(ev.subType);
                                                        const isClose = evPnl !== 0;

                                                        // Timeline node only shows position side (LONG/SHORT) or closing
                                                        // type (CUTLOSS/TAKE PROFIT), realized PnL, and date/time — full
                                                        // detail (contracts, fill price, order id, etc.) stays in the
                                                        // popup when the node is clicked.
                                                        // For non-closing events (adding/opening a position), the more
                                                        // useful label is the position side (LONG/SHORT) rather than the
                                                        // raw buy/sell action — readers care about "adding to a
                                                        // short/long", not just "this was a buy/sell order".
                                                        const sideWord = subCls === "sell" ? "SHORT" : "LONG";

                                                        // Dot color follows the order's side consistently, not the
                                                        // profit/loss outcome — Buy/Open Long is always green, Sell/Open
                                                        // Short is always red, matching Buy/Sell convention on any
                                                        // exchange. The closing event's profit/loss is already carried by
                                                        // the adjacent (TAKE PROFIT)/(CUTLOSS) tag, so the dot doesn't
                                                        // need to double as an outcome indicator (previously confusing:
                                                        // a losing "Buy" that closed a Short showed up red).
                                                        const dotCls = subCls === "sell" ? "sl" : "tp";

                                                        // Backend "triggerType" = confirmed via the actual TP/SL algo
                                                        // order (conditional/oco) — most accurate when present. If it
                                                        // can't be detected (e.g. the linking field isn't reliable, or
                                                        // the position was closed manually), fall back to the closing
                                                        // event's own PnL sign so every closing event (Buy closing a
                                                        // Short, Sell closing a Long) is still clearly labeled win/loss.
                                                        const triggerType = ev.triggerType as string | undefined;
                                                        const triggerTag = triggerType === "tp"
                                                            ? "TAKE PROFIT"
                                                            : triggerType === "sl"
                                                                ? "CUTLOSS"
                                                                : isClose
                                                                    ? (evPnl > 0 ? "TAKE PROFIT" : "CUTLOSS")
                                                                    : null;
                                                        // Tag color follows the OUTCOME (unlike dotCls, which follows order side).
                                                        const tagCls = triggerTag === "TAKE PROFIT" ? "tp" : "sl";
                                                        // The most recent checkpoint (rightmost) is marked distinctly,
                                                        // like HEAD in a git graph, so the position's current status is obvious at a glance.
                                                        const isLatest = i === arr.length - 1;

                                                        return (
                                                            <div
                                                                key={i}
                                                                className={`pe-node ${isLatest ? "current" : ""}`}
                                                                onClick={() => openPeModal(ev, t.coin)}
                                                            >
                                                                <div className="pe-node-top">
                                                                    <div className="pe-node-line1">
                                                                        {/* Kalau closing event (ada tag TAKE PROFIT/CUTLOSS),
                                                                            cukup tampilin tag-nya aja — nggak perlu bareng BUY/SELL
                                                                            lagi soalnya jadi berlebihan (posisi short yg TP juga
                                                                            secara teknis "Buy", tapi yang relevan buat dibaca ya
                                                                            hasilnya). BUY/SELL cuma muncul kalau belum ada hasil,
                                                                            misalnya order nambah/buka posisi. */}
                                                                        {triggerTag ? (
                                                                            <span className={`pe-tl-tag ${tagCls}`}>{triggerTag}</span>
                                                                        ) : (
                                                                            <span className={`pe-node-side ${subCls}`}>{sideWord}</span>
                                                                        )}
                                                                    </div>
                                                                    {/* Baris amount selalu di-render (placeholder kalau bukan
                                                                        closing trade) supaya tinggi label area sama rata di
                                                                        semua node — dot jadi presisi sejajar satu garis. */}
                                                                    <span className={`pe-tl-amt ${isClose ? (evPnl >= 0 ? "g" : "r") : "placeholder"}`}>
                                                                        {isClose ? `${evPnl >= 0 ? "+" : "-"}${formatUsd(evPnl)}` : "—"}
                                                                    </span>
                                                                </div>

                                                                <span className={`pe-tl-dot ${dotCls}`} />

                                                                <span className="pe-node-bottom pe-tl-sub">{evTs ? formatDateTime(evTs) : "—"}</span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Trade journal — catatan bebas + tag strategi milik user sendiri,
                                        beda dari Order History di atas (yang itu data OKX apa adanya).
                                        Ini yang paling kepake buat belajar dari histori trading: kenapa
                                        trade ini diambil, setup apa, apa yang mau dievaluasi lain kali. */}
                                    <div className="journal-wrap">
                                        <div className="journal-header">
                                            <span className="journal-title">Trade Journal</span>
                                            {journal && !journal.loading && (
                                                <span className={`journal-status ${journal.dirty ? "dirty" : ""}`}>
                                                    {journal.saving
                                                        ? "Menyimpan…"
                                                        : journal.dirty
                                                            ? "Belum disimpan"
                                                            : journal.savedAt
                                                                ? "Tersimpan"
                                                                : ""}
                                                </span>
                                            )}
                                        </div>

                                        {!journal || journal.loading ? (
                                            <div className="pe-empty">Memuat journal...</div>
                                        ) : (
                                            <>
                                                <div className="journal-tags">
                                                    {journal.tags.map(tag => (
                                                        <span className="journal-tag" key={tag}>
                                                            {tag}
                                                            <button
                                                                type="button"
                                                                className="journal-tag-remove"
                                                                onClick={() => removeJournalTag(t.journalKey, tag)}
                                                                aria-label={`Hapus tag ${tag}`}
                                                            >
                                                                ×
                                                            </button>
                                                        </span>
                                                    ))}
                                                    <input
                                                        type="text"
                                                        className="journal-tag-input"
                                                        placeholder="+ tag"
                                                        value={tagDraft}
                                                        onChange={(e) =>
                                                            setTagDraftById(prev => ({ ...prev, [t.journalKey]: e.target.value }))
                                                        }
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter" || e.key === ",") {
                                                                e.preventDefault();
                                                                addJournalTag(t.journalKey);
                                                            }
                                                        }}
                                                    />
                                                </div>

                                                <textarea
                                                    className="journal-note"
                                                    placeholder="Kenapa ambil trade ini? Setup apa yang dipakai, apa yang bisa dievaluasi..."
                                                    value={journal.note}
                                                    onChange={(e) => setJournalNote(t.journalKey, e.target.value)}
                                                    rows={3}
                                                />

                                                {journal.error && (
                                                    <div className="pe-empty pe-error">⚠ {journal.error}</div>
                                                )}

                                                <div className="journal-actions">
                                                    <button
                                                        type="button"
                                                        className="journal-save-btn"
                                                        disabled={!journal.dirty || journal.saving}
                                                        onClick={() => saveJournal(t.journalKey, t.posId, t.cTime)}
                                                    >
                                                        {journal.saving ? "Menyimpan…" : "Simpan"}
                                                    </button>
                                                    <a className="journal-open-link" href="#/journal"
                                                       title="Catatan ini juga muncul di halaman Journal">
                                                        Buka di Journal →
                                                    </a>
                                                </div>
                                            </>
                                        )}
                                    </div>

                                    <div className="note-row">
                                        <span className="note-tag">🏷️ {t.note}</span>
                                        <span className="note-time">📅 {formatDateTime(t.ts)}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {totalPages > 1 && (
                <div className="pagi-container">
                    <button
                        className="pagi-btn"
                        disabled={currentPage === 1}
                        onClick={() => { setCurrentPage(currentPage - 1); setExpandedId(null); }}
                    >
                        ◀ Prev
                    </button>
                    <span className="pagi-text">
                        Page <strong>{currentPage}</strong> of {totalPages}
                    </span>
                    <button
                        className="pagi-btn"
                        disabled={currentPage === totalPages}
                        onClick={() => { setCurrentPage(currentPage + 1); setExpandedId(null); }} 
                    >
                        Next ▶
                    </button>
                </div>
            )}

            {peModal && (() => {
                const ev = peModal.ev;
                const evPnl = parseFloat(ev.pnl || "0");
                const evFee = parseFloat(ev.fee || "0");
                const evPx = parseFloat(ev.px || "0");
                const evSz = ev.sz || "—";
                const evTs = ev.ts ? parseInt(ev.ts, 10) : null;
                const { label: subLabel, cls: subCls } = subTypeInfo(ev.subType);
                const isModalClose = evPnl !== 0;
                const modalTriggerType = ev.triggerType as string | undefined;
                const modalTriggerTag = modalTriggerType === "tp"
                    ? "TAKE PROFIT"
                    : modalTriggerType === "sl"
                        ? "CUTLOSS"
                        : isModalClose
                            ? (evPnl > 0 ? "TAKE PROFIT" : "CUTLOSS")
                            : null;
                // Tag color follows the outcome (win/loss), not the Buy/Sell side.
                const modalTagCls = modalTriggerTag === "TAKE PROFIT" ? "tp" : "sl";
                // Card's top accent color follows PnL outcome — neutral (dim
                // blue) when there's no outcome yet (an opening/adding order).
                const outcomeAcc = isModalClose ? (evPnl >= 0 ? "acc-g" : "acc-r") : "acc-n";

                return (
                    <div className="pe-modal-backdrop" onClick={closePeModal}>
                        <div className={`pe-modal-card ${outcomeAcc}`} onClick={(e) => e.stopPropagation()}>
                            <button className="pe-modal-close" onClick={closePeModal} aria-label="Tutup">✕</button>

                            <div className="pe-top">
                                <div className="pe-top-row1">
                                    <div className="pe-coin">{renderCoinSvg(peModal.coin, 28)}</div>
                                    <div className="pe-top-badges">
                                        <span className={`pe-badge ${subCls}`}>{subLabel}</span>
                                        {modalTriggerTag && (
                                            <span className={`pe-tl-tag ${modalTagCls}`}>{modalTriggerTag}</span>
                                        )}
                                    </div>
                                    {evPnl !== 0 && (
                                        <span className={`pe-pnl ${evPnl >= 0 ? "g" : "r"}`}>
                                            {evPnl >= 0 ? "+" : "-"}{formatUsd(evPnl)}
                                        </span>
                                    )}
                                </div>
                                <span className="pe-time">{evTs ? formatDateTime(evTs) : "—"}</span>
                            </div>

                            <div className="pe-stat-grid">
                                <div className="pe-stat">
                                    <span className="pe-stat-lbl">Filled</span>
                                    <span className="pe-stat-val">{evSz}</span>
                                    <span className="pe-unit">contracts</span>
                                </div>
                                <div className="pe-stat">
                                    <span className="pe-stat-lbl">Fill Price</span>
                                    <span className="pe-stat-val">{evPx > 0 ? formatPrc(evPx) : "—"}</span>
                                </div>
                                <div className="pe-stat">
                                    <span className="pe-stat-lbl">Fee</span>
                                    <span className={`pe-stat-val ${evFee >= 0 ? "g" : "r"}`}>
                                        {evFee >= 0 ? "+" : "-"}{formatUsd(Math.abs(evFee))}
                                    </span>
                                </div>
                            </div>

                            <div className="pe-orderid">
                                <span>Order ID</span>
                                {ev.ordId ? (
                                    <div className="pe-orderid-value">
                                        <span className="mono">{truncateMiddle(ev.ordId)}</span>
                                        <button
                                            type="button"
                                            className="pe-copy-btn"
                                            onClick={() => copyOrderId(ev.ordId)}
                                            aria-label="Salin Order ID"
                                            title="Salin Order ID"
                                        >
                                            {copiedOrderId === ev.ordId ? "✓" : "⧉"}
                                        </button>
                                    </div>
                                ) : (
                                    <span className="mono">—</span>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}

            {shareData && <ShareCard data={shareData} onClose={() => setShareData(null)} />}
        </div>
    );
}

export default TradingHistoryList;