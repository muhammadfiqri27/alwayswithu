import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type {
    JournalMeta,
    JournalTrade,
    JournalTradeInput,
    OkxJournalInput,
    OkxPositionCandidate,
    TradeSide,
} from "../../services/journalTypes";
import { JournalApiError } from "../../services/journalApi";
import OkxPositionList from "./OkxPositionList";
import { fmtNum, fmtPct, fmtR, fmtUsd, isoToLocalInput, localInputToIso, pnlClass } from "./journalFormat";

interface Props {
    /** null = create a new trade */
    trade: JournalTrade | null;
    meta: JournalMeta;
    onSubmit: (input: JournalTradeInput) => Promise<void>;
    /** Create mode only: save a position picked from OKX history (numbers re-read from OKX server-side). */
    onSubmitOkx?: (input: OkxJournalInput) => Promise<void>;
    onClose: () => void;
}

const TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1H", "2H", "4H", "1D", "1W"];
const DEFAULT_EMOTIONS = ["Calm", "Confident", "FOMO", "Fear", "Greedy", "Revenge", "Bored", "Tired"];

type SizeUnit = "coin" | "usd";

interface FormState {
    symbol: string;
    exchange: string;
    side: TradeSide;
    entryPrice: string;
    exitPrice: string;
    size: string;
    sizeUnit: SizeUnit;
    leverage: string;
    stopLoss: string;
    takeProfit: string;
    fees: string;
    realizedPnl: string;
    setup: string;
    timeframe: string;
    emotion: string;
    rating: number;
    notes: string;
    tags: string[];
    openedAt: string;
    closedAt: string;
}

const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function initialState(t: JournalTrade | null): FormState {
    return {
        symbol: t?.symbol ?? "",
        exchange: t?.exchange ?? "OKX",
        side: t?.side ?? "LONG",
        entryPrice: str(t?.entryPrice),
        exitPrice: str(t?.exitPrice),
        size: str(t?.size),
        sizeUnit: "coin",
        leverage: str(t?.leverage),
        stopLoss: str(t?.stopLoss),
        takeProfit: str(t?.takeProfit),
        fees: t ? str(t.fees) : "",
        // Imported trades keep the exchange's exact PnL unless the user clears it.
        realizedPnl: t?.source === "OKX" ? str(t.realizedPnl) : "",
        setup: t?.setup ?? "",
        timeframe: t?.timeframe ?? "",
        emotion: t?.emotion ?? "",
        rating: t?.rating ?? 0,
        notes: t?.notes ?? "",
        tags: t?.tags ?? [],
        openedAt: t ? isoToLocalInput(t.openedAt) : isoToLocalInput(new Date().toISOString()),
        closedAt: isoToLocalInput(t?.closedAt),
    };
}

/** "" -> null, otherwise a finite number or NaN (flagged by validation). */
const num = (v: string): number | null => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function JournalTradeForm({ trade, meta, onSubmit, onSubmitOkx, onClose }: Props) {
    const [f, setF] = useState<FormState>(() => initialState(trade));
    const [tagDraft, setTagDraft] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(Boolean(trade?.source === "OKX"));
    const firstFieldRef = useRef<HTMLInputElement>(null);
    /** Position picked from OKX history: trade numbers come from it and are locked. */
    const [linked, setLinked] = useState<OkxPositionCandidate | null>(null);
    const [pickerOpen, setPickerOpen] = useState(false);
    const locked = linked !== null;
    const canPickOkx = trade === null && Boolean(onSubmitOkx);

    const pickOkx = (c: OkxPositionCandidate) => {
        setF((s) => ({
            ...s,
            symbol: c.symbol,
            exchange: "OKX",
            side: c.side,
            entryPrice: str(c.entryPrice),
            exitPrice: str(c.exitPrice),
            size: str(c.size),
            sizeUnit: "coin",
            leverage: str(c.leverage),
            fees: str(c.fees),
            realizedPnl: str(c.realizedPnl),
            openedAt: isoToLocalInput(c.openedAt),
            closedAt: isoToLocalInput(c.closedAt),
            tags: Array.from(new Set([...s.tags, ...c.tags])).slice(0, 15),
        }));
        setLinked(c);
        setPickerOpen(false);
        setShowAdvanced(true);
        setErrors({});
        setSubmitError(null);
    };

    useEffect(() => {
        firstFieldRef.current?.focus();
        const onKey = (e: globalThis.KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setF((s) => ({ ...s, [key]: value }));

    // Size is stored in coin units; allow typing it as USDT notional instead.
    const sizeInCoin = useMemo(() => {
        const size = num(f.size);
        const entry = num(f.entryPrice);
        if (size === null || Number.isNaN(size)) return null;
        if (f.sizeUnit === "coin") return size;
        return entry && entry > 0 ? size / entry : null;
    }, [f.size, f.sizeUnit, f.entryPrice]);

    // Live preview mirrors JournalMath on the backend.
    const preview = useMemo(() => {
        const entry = num(f.entryPrice);
        const exit = num(f.exitPrice);
        const sl = num(f.stopLoss);
        const tp = num(f.takeProfit);
        const fees = num(f.fees) ?? 0;
        const lev = num(f.leverage) ?? 1;
        const sign = f.side === "LONG" ? 1 : -1;
        const size = sizeInCoin;
        const ok = (v: number | null): v is number => v !== null && Number.isFinite(v);

        const risk = ok(entry) && ok(sl) && ok(size) ? Math.abs(entry - sl) * size : null;
        const plannedRR = ok(entry) && ok(sl) && ok(tp) && entry !== sl ? Math.abs(tp - entry) / Math.abs(entry - sl) : null;
        const override = num(f.realizedPnl);
        const net = ok(override) ? override
            : ok(entry) && ok(exit) && ok(size) ? (exit - entry) * size * sign - fees : null;
        const r = net !== null && risk ? net / risk : null;
        const margin = ok(entry) && ok(size) ? (entry * size) / (lev > 0 ? lev : 1) : null;
        const roe = net !== null && margin ? (net / margin) * 100 : null;
        const notional = ok(entry) && ok(size) ? entry * size : null;
        return { risk, plannedRR, net, r, roe, notional, margin };
    }, [f, sizeInCoin]);

    const addTag = (raw: string) => {
        const parts = raw.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
        if (parts.length === 0) return;
        setF((s) => ({ ...s, tags: Array.from(new Set([...s.tags, ...parts])).slice(0, 15) }));
        setTagDraft("");
    };

    const onTagKey = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addTag(tagDraft);
        } else if (e.key === "Backspace" && tagDraft === "" && f.tags.length > 0) {
            setF((s) => ({ ...s, tags: s.tags.slice(0, -1) }));
        }
    };

    function validate(): { input: JournalTradeInput | null; errs: Record<string, string> } {
        const errs: Record<string, string> = {};
        const positive = (key: string, v: number | null, required: boolean) => {
            if (v === null) {
                if (required) errs[key] = "Wajib diisi";
            } else if (!Number.isFinite(v) || v <= 0) {
                errs[key] = "Harus angka > 0";
            }
        };

        const symbol = f.symbol.trim().toUpperCase();
        if (!symbol) errs.symbol = "Wajib diisi";
        else if (!/^[A-Z0-9._/-]{1,40}$/.test(symbol)) errs.symbol = "Format tidak valid (contoh: BTC-USDT)";

        const entry = num(f.entryPrice);
        const exit = num(f.exitPrice);
        const sl = num(f.stopLoss);
        const tp = num(f.takeProfit);
        const lev = num(f.leverage);
        const fees = num(f.fees);
        const override = num(f.realizedPnl);
        positive("entryPrice", entry, true);
        positive("exitPrice", exit, false);
        positive("stopLoss", sl, false);
        positive("takeProfit", tp, false);
        if (sizeInCoin === null || !Number.isFinite(sizeInCoin) || sizeInCoin <= 0) {
            errs.size = num(f.size) === null ? "Wajib diisi" : "Harus angka > 0 (isi entry dulu kalau pakai USDT)";
        }
        if (lev !== null && (!Number.isFinite(lev) || lev < 1 || lev > 500)) errs.leverage = "1 – 500";
        if (fees !== null && (!Number.isFinite(fees) || fees < 0)) errs.fees = "Harus ≥ 0";
        if (override !== null && !Number.isFinite(override)) errs.realizedPnl = "Harus angka";

        const openedAt = localInputToIso(f.openedAt);
        const closedAt = localInputToIso(f.closedAt);
        if (!openedAt) errs.openedAt = "Wajib diisi";
        if (exit !== null && !closedAt) errs.closedAt = "Wajib diisi kalau ada exit price";
        if (exit === null && closedAt) errs.exitPrice = "Isi exit price kalau trade sudah ditutup";
        if (openedAt && closedAt && new Date(closedAt) < new Date(openedAt)) errs.closedAt = "Tidak boleh sebelum waktu entry";

        if (Object.keys(errs).length > 0) return { input: null, errs };

        return {
            errs,
            input: {
                symbol,
                exchange: f.exchange.trim() || null,
                side: f.side,
                entryPrice: entry as number,
                exitPrice: exit,
                size: Number((sizeInCoin as number).toFixed(10)),
                leverage: lev,
                stopLoss: sl,
                takeProfit: tp,
                fees: fees ?? 0,
                realizedPnl: override,
                setup: f.setup.trim() || null,
                timeframe: f.timeframe || null,
                emotion: f.emotion.trim() || null,
                rating: f.rating > 0 ? f.rating : null,
                notes: f.notes.trim() || null,
                tags: tagDraft.trim() ? Array.from(new Set([...f.tags, tagDraft.trim().toLowerCase()])) : f.tags,
                openedAt: openedAt as string,
                closedAt: exit !== null ? closedAt : null,
            },
        };
    }

    /** Linked mode: only the review is validated/sent; OKX's numbers are authoritative. */
    function validateReview(c: OkxPositionCandidate): { input: OkxJournalInput | null; errs: Record<string, string> } {
        const errs: Record<string, string> = {};
        const sl = num(f.stopLoss);
        const tp = num(f.takeProfit);
        if (sl !== null && (!Number.isFinite(sl) || sl <= 0)) errs.stopLoss = "Harus angka > 0";
        if (tp !== null && (!Number.isFinite(tp) || tp <= 0)) errs.takeProfit = "Harus angka > 0";
        if (Object.keys(errs).length > 0) return { input: null, errs };
        return {
            errs,
            input: {
                externalId: c.externalId,
                stopLoss: sl,
                takeProfit: tp,
                setup: f.setup.trim() || null,
                timeframe: f.timeframe || null,
                emotion: f.emotion.trim() || null,
                rating: f.rating > 0 ? f.rating : null,
                notes: f.notes.trim() || null,
                tags: tagDraft.trim() ? Array.from(new Set([...f.tags, tagDraft.trim().toLowerCase()])) : f.tags,
            },
        };
    }

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setSubmitError(null);
        if (linked && onSubmitOkx) {
            const { input, errs } = validateReview(linked);
            setErrors(errs);
            if (!input) return;
            setSaving(true);
            try {
                await onSubmitOkx(input);
            } catch (err) {
                if (err instanceof JournalApiError) {
                    setErrors(err.fieldErrors);
                    setSubmitError(err.message);
                } else {
                    setSubmitError("Gagal menyimpan trade.");
                }
            } finally {
                setSaving(false);
            }
            return;
        }
        const { input, errs } = validate();
        setErrors(errs);
        if (!input) return;
        setSaving(true);
        try {
            await onSubmit(input);
        } catch (err) {
            if (err instanceof JournalApiError) {
                setErrors(err.fieldErrors);
                setSubmitError(err.message);
            } else {
                setSubmitError("Gagal menyimpan trade.");
            }
        } finally {
            setSaving(false);
        }
    };

    const field = (key: string) => (errors[key] ? <span className="jf-error">{errors[key]}</span> : null);
    const emotions = Array.from(new Set([...DEFAULT_EMOTIONS, ...meta.emotions]));
    const isClosed = f.exitPrice.trim() !== "";

    return (
        <div className="jf-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <form className="jf-modal" onSubmit={handleSubmit} noValidate aria-labelledby="jf-title">
                <header className="jf-header">
                    <h2 id="jf-title">{trade ? "Edit Trade" : locked ? "Catat Trade dari OKX" : "Catat Trade Baru"}</h2>
                    {(trade?.source === "OKX" || locked) && <span className="j-chip">{locked ? "Tertaut OKX" : "Import OKX"}</span>}
                    <button type="button" className="j-icon-btn" onClick={onClose} aria-label="Tutup">✕</button>
                </header>

                <div className="jf-body">
                    <section className="jf-section">
                        {canPickOkx && (
                            <div className={`jf-okx ${locked ? "linked" : ""}`}>
                                {linked ? (
                                    <div className="jf-okx-linked">
                                        <span>
                                            Tertaut ke posisi OKX <b>#{linked.posId}</b> — angka trade diambil langsung dari OKX dan dikunci.
                                            Isi review di bawah.
                                        </span>
                                        <span className="jf-okx-actions">
                                            <button type="button" className="j-link" onClick={() => setPickerOpen((v) => !v)}>Ganti</button>
                                            <button type="button" className="j-link" onClick={() => { setLinked(null); setPickerOpen(false); }}>
                                                Lepas tautan
                                            </button>
                                        </span>
                                    </div>
                                ) : (
                                    <div className="jf-okx-linked">
                                        <span>Trade ini dari OKX? Ambil dari riwayat supaya angkanya persis dan tidak dobel saat Import OKX.</span>
                                        <button type="button" className="j-btn xs" onClick={() => setPickerOpen((v) => !v)}
                                                aria-expanded={pickerOpen}>
                                            {pickerOpen ? "Tutup riwayat" : "⇣ Ambil dari riwayat OKX"}
                                        </button>
                                    </div>
                                )}
                                {pickerOpen && (
                                    <OkxPositionList mode="create" selectedId={linked?.externalId ?? null} onSelect={pickOkx} />
                                )}
                            </div>
                        )}
                        <div className="jf-row">
                            <label className="jf-field grow">
                                <span>Pair</span>
                                <input ref={firstFieldRef} list="jf-symbols" value={f.symbol} placeholder="BTC-USDT" readOnly={locked}
                                       onChange={(e) => set("symbol", e.target.value)} autoComplete="off" />
                                <datalist id="jf-symbols">
                                    {meta.symbols.map((s) => <option key={s} value={s} />)}
                                </datalist>
                                {field("symbol")}
                            </label>
                            <label className="jf-field">
                                <span>Exchange</span>
                                <input value={f.exchange} onChange={(e) => set("exchange", e.target.value)} placeholder="OKX" readOnly={locked} />
                                {field("exchange")}
                            </label>
                            <div className="jf-field">
                                <span>Side</span>
                                <div className="jf-side" role="radiogroup" aria-label="Side">
                                    {(["LONG", "SHORT"] as TradeSide[]).map((s) => (
                                        <button key={s} type="button" role="radio" aria-checked={f.side === s}
                                                className={`jf-side-btn ${s.toLowerCase()} ${f.side === s ? "active" : ""}`}
                                                disabled={locked && f.side !== s}
                                                onClick={() => !locked && set("side", s)}>
                                            {s === "LONG" ? "▲ Long" : "▼ Short"}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="jf-grid">
                            <label className="jf-field">
                                <span>Entry price</span>
                                <input inputMode="decimal" value={f.entryPrice} readOnly={locked} onChange={(e) => set("entryPrice", e.target.value)} />
                                {field("entryPrice")}
                            </label>
                            <label className="jf-field">
                                <span>Exit price <em>(kosong = masih open)</em></span>
                                <input inputMode="decimal" value={f.exitPrice} readOnly={locked} onChange={(e) => {
                                    const v = e.target.value;
                                    // First exit price typed -> default the exit time to "now".
                                    setF((s) => ({
                                        ...s,
                                        exitPrice: v,
                                        closedAt: v.trim() && !s.closedAt ? isoToLocalInput(new Date().toISOString()) : s.closedAt,
                                    }));
                                }} />
                                {field("exitPrice")}
                            </label>
                            <label className="jf-field">
                                <span className="jf-label-row">
                                    Size
                                    <span className="jf-unit">
                                        {(["coin", "usd"] as SizeUnit[]).map((u) => (
                                            <button key={u} type="button" className={f.sizeUnit === u ? "active" : ""}
                                                    disabled={locked} onClick={() => set("sizeUnit", u)}>
                                                {u === "coin" ? "Coin" : "USDT"}
                                            </button>
                                        ))}
                                    </span>
                                </span>
                                <input inputMode="decimal" value={f.size} readOnly={locked} onChange={(e) => set("size", e.target.value)}
                                       placeholder={f.sizeUnit === "coin" ? "0.05" : "500"} />
                                {f.sizeUnit === "usd" && sizeInCoin !== null && Number.isFinite(sizeInCoin) && (
                                    <span className="jf-hint">≈ {fmtNum(sizeInCoin, 6)} coin</span>
                                )}
                                {field("size")}
                            </label>
                            <label className="jf-field">
                                <span>Leverage</span>
                                <input inputMode="decimal" value={f.leverage} readOnly={locked} onChange={(e) => set("leverage", e.target.value)} placeholder="10" />
                                {field("leverage")}
                            </label>
                            <label className="jf-field">
                                <span>Stop loss</span>
                                <input inputMode="decimal" value={f.stopLoss} onChange={(e) => set("stopLoss", e.target.value)} />
                                {field("stopLoss")}
                            </label>
                            <label className="jf-field">
                                <span>Take profit</span>
                                <input inputMode="decimal" value={f.takeProfit} onChange={(e) => set("takeProfit", e.target.value)} />
                                {field("takeProfit")}
                            </label>
                            <label className="jf-field">
                                <span>Fee total (USDT)</span>
                                <input inputMode="decimal" value={f.fees} readOnly={locked} onChange={(e) => set("fees", e.target.value)} placeholder="0" />
                                {field("fees")}
                            </label>
                            <label className="jf-field">
                                <span>Waktu entry</span>
                                <input type="datetime-local" value={f.openedAt} readOnly={locked} onChange={(e) => set("openedAt", e.target.value)} />
                                {field("openedAt")}
                            </label>
                            <label className="jf-field">
                                <span>Waktu exit</span>
                                <input type="datetime-local" value={f.closedAt} onChange={(e) => set("closedAt", e.target.value)}
                                       readOnly={locked} disabled={!isClosed && !f.closedAt} />
                                {field("closedAt")}
                            </label>
                        </div>

                        <button type="button" className="jf-advanced-toggle" onClick={() => setShowAdvanced((v) => !v)}
                                aria-expanded={showAdvanced}>
                            {showAdvanced ? "▾" : "▸"} Override PnL (opsional)
                        </button>
                        {showAdvanced && (
                            <label className="jf-field jf-override">
                                <span>Realized PnL bersih (USDT) — kosongkan untuk dihitung otomatis</span>
                                <input inputMode="decimal" value={f.realizedPnl} readOnly={locked} onChange={(e) => set("realizedPnl", e.target.value)} />
                                {field("realizedPnl")}
                            </label>
                        )}
                    </section>

                    <aside className="jf-preview" aria-live="polite">
                        <div className="jf-preview-title">Preview</div>
                        <div className="jf-preview-row">
                            <span>Status</span><b>{isClosed ? "CLOSED" : "OPEN"}</b>
                        </div>
                        <div className="jf-preview-row">
                            <span>Notional</span><b>{fmtUsd(preview.notional)}</b>
                        </div>
                        <div className="jf-preview-row">
                            <span>Margin</span><b>{fmtUsd(preview.margin)}</b>
                        </div>
                        <div className="jf-preview-row">
                            <span>Risk (ke SL)</span><b>{fmtUsd(preview.risk)}</b>
                        </div>
                        <div className="jf-preview-row">
                            <span>Planned R:R</span><b>{preview.plannedRR !== null ? `1 : ${preview.plannedRR.toFixed(2)}` : "—"}</b>
                        </div>
                        <div className="jf-preview-divider" />
                        <div className="jf-preview-row big">
                            <span>Net PnL</span><b className={pnlClass(preview.net)}>{fmtUsd(preview.net, { sign: true })}</b>
                        </div>
                        <div className="jf-preview-row">
                            <span>R-multiple</span><b className={pnlClass(preview.r)}>{fmtR(preview.r)}</b>
                        </div>
                        <div className="jf-preview-row">
                            <span>ROE</span><b className={pnlClass(preview.roe)}>{fmtPct(preview.roe, true)}</b>
                        </div>
                    </aside>
                </div>

                <section className="jf-section jf-review">
                    <div className="jf-grid three">
                        <label className="jf-field">
                            <span>Setup / strategi</span>
                            <input list="jf-setups" value={f.setup} onChange={(e) => set("setup", e.target.value)} placeholder="Breakout, S/R flip…" />
                            <datalist id="jf-setups">
                                {meta.setups.map((s) => <option key={s} value={s} />)}
                            </datalist>
                            {field("setup")}
                        </label>
                        <label className="jf-field">
                            <span>Timeframe</span>
                            <select value={f.timeframe} onChange={(e) => set("timeframe", e.target.value)}>
                                <option value="">—</option>
                                {Array.from(new Set([...TIMEFRAMES, ...meta.timeframes])).map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                        </label>
                        <label className="jf-field">
                            <span>Emosi saat entry</span>
                            <input list="jf-emotions" value={f.emotion} onChange={(e) => set("emotion", e.target.value)} />
                            <datalist id="jf-emotions">
                                {emotions.map((s) => <option key={s} value={s} />)}
                            </datalist>
                            {field("emotion")}
                        </label>
                    </div>

                    <div className="jf-row">
                        <div className="jf-field grow">
                            <span>Tags <em>(Enter / koma untuk menambah)</em></span>
                            <div className="jf-tags">
                                {f.tags.map((t) => (
                                    <span key={t} className="j-tag">
                                        {t}
                                        <button type="button" aria-label={`Hapus tag ${t}`}
                                                onClick={() => set("tags", f.tags.filter((x) => x !== t))}>×</button>
                                    </span>
                                ))}
                                <input list="jf-tags" value={tagDraft} onChange={(e) => setTagDraft(e.target.value)}
                                       onKeyDown={onTagKey} onBlur={() => addTag(tagDraft)}
                                       placeholder={f.tags.length ? "" : "fomo, late-entry, a+ setup"} />
                                <datalist id="jf-tags">
                                    {meta.tags.filter((t) => !f.tags.includes(t)).map((t) => <option key={t} value={t} />)}
                                </datalist>
                            </div>
                            {field("tags")}
                        </div>
                        <div className="jf-field">
                            <span>Rating eksekusi</span>
                            <div className="jf-rating" role="radiogroup" aria-label="Rating eksekusi">
                                {[1, 2, 3, 4, 5].map((n) => (
                                    <button key={n} type="button" role="radio" aria-checked={f.rating === n}
                                            aria-label={`${n} bintang`}
                                            className={n <= f.rating ? "on" : ""}
                                            onClick={() => set("rating", f.rating === n ? 0 : n)}>★</button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <label className="jf-field">
                        <span>Catatan — alasan entry, apa yang bagus / salah, pelajaran</span>
                        <textarea rows={4} maxLength={10000} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
                        {field("notes")}
                    </label>
                </section>

                <footer className="jf-footer">
                    {submitError && <span className="jf-submit-error" role="alert">{submitError}</span>}
                    <button type="button" className="j-btn ghost" onClick={onClose}>Batal</button>
                    <button type="submit" className="j-btn primary" disabled={saving}>
                        {saving ? "Menyimpan…" : trade ? "Simpan perubahan" : locked ? "Simpan trade OKX" : "Simpan trade"}
                    </button>
                </footer>
            </form>
        </div>
    );
}

export default JournalTradeForm;
