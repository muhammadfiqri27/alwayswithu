import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { api } from "../../services/apiClient";
import { toPair } from "../../utils/pair";
import { parseInput, priceString, type CalcSide } from "./positionCalc";
import { DEFAULT_PAIR, type CalculatorModel } from "./useCalculator";
import { useCurrency } from "../../currency/useCurrency";
import { setKursLive, setKursManual } from "../../currency/currencyStore";
import { fmtMoney, showsIdr, type MoneyCtx } from "../../currency/format";
import "../../style/PositionCalculator.scss";

const MULTIPLE_PRESETS = ["1", "1.5", "2", "3"];
const RR_PRESETS = ["1.5", "2", "3"];
const COMMON_PAIRS = [
    "BTC-USDT", "ETH-USDT", "SOL-USDT", "XRP-USDT", "DOGE-USDT", "BNB-USDT", "ADA-USDT", "AVAX-USDT",
    "LINK-USDT", "SUI-USDT", "TON-USDT", "LTC-USDT", "DOT-USDT", "PEPE-USDT", "HYPE-USDT", "NEAR-USDT",
];

/** Plain USD/USDT (the unit the exchange order form takes), regardless of the display currency. */
const USD_CTX: MoneyCtx = { currency: "usd", kurs: null };
const usd = (v: number) => fmtMoney(v, USD_CTX);
const pct = (v: number) => `${(v * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
const price = (v: number) => {
    const a = Math.abs(v);
    return v.toLocaleString("en-US", { maximumFractionDigits: a >= 100 ? 2 : a >= 1 ? 4 : 6 });
};
const ratio = (v: number) => `1 : ${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const coinAmount = (v: number) => v.toLocaleString("en-US", { maximumSignificantDigits: 4 });

interface Props {
    model: CalculatorModel;
}

/**
 * Position size calculator. Works out margin, size, SL and TP so a stop-out loses exactly the
 * chosen % of equity. It only calculates: nothing is sent to the exchange — the order is placed
 * by hand in OKX, and "Salin ringkasan" copies the numbers for that.
 */
function PositionCalculator({ model }: Props) {
    const { form, set, update, reset, hasLive, liveEquity, leverage, outcome, result: r, pair, instId } = model;

    // Pair input: edits stay local until committed (blur / Enter / picking a suggestion), so the
    // saved setup and the live price lookup do not change on every typed letter.
    const [pairDraft, setPairDraft] = useState(form.pair);
    const commitPair = (raw: string) => {
        const next = toPair(raw);
        if (next) {
            // A new coin: entry, SL and TP prices of the old one are meaningless, so they are cleared. Modal,
            // risk, leverage, side and R:R are the trader's setup, not tied to a coin, and stay.
            if (next !== form.pair) {
                update({ pair: next, entry: "", slPrice: "", tpPrice: "" });
                setPriceError(null);
            }
            setPairDraft(next);
        } else {
            setPairDraft(form.pair);
        }
    };

    // Dropdown: opening it (arrow button / focus) lists every suggestion; only once the user types
    // does it filter, so the field holding "BTC-USDT" never hides the other pairs.
    const pairListId = useId();
    const [pairOpen, setPairOpen] = useState(false);
    const [pairTyped, setPairTyped] = useState(false);
    const [pairIdx, setPairIdx] = useState(0);
    const closePairList = () => { setPairOpen(false); setPairTyped(false); };
    const choosePair = (p: string) => { commitPair(p); closePairList(); };

    // Every USDT perpetual OKX lists, fetched once. Failure just leaves the built-in list in place.
    const [okxPairs, setOkxPairs] = useState<string[]>([]);
    useEffect(() => {
        let alive = true;
        api.getPairs()
            .then((r) => { if (alive && Array.isArray(r.pairs)) setOkxPairs(r.pairs.filter((p) => typeof p === "string")); })
            .catch(() => { /* keep the fallback list */ });
        return () => { alive = false; };
    }, []);

    // Pairs seen in the wallet's own OKX data come first, then OKX's full list.
    const { activePositions, activeOrders, closedPositionsHistory } = useSelector((s: RootState) => s.ws);
    const suggestions = useMemo(() => {
        const seen = new Set<string>();
        const add = (list: unknown) => {
            for (const row of Array.isArray(list) ? list : []) {
                const p = toPair(typeof row?.instId === "string" ? row.instId : null);
                if (p) seen.add(p);
            }
        };
        add(activePositions);
        add(activeOrders);
        add(closedPositionsHistory);
        // then every perpetual OKX lists (busiest first); the short built-in list only covers the case
        // where that lookup has not arrived or failed.
        (okxPairs.length ? okxPairs : COMMON_PAIRS).forEach((p) => seen.add(p));
        return [...seen];
    }, [activePositions, activeOrders, closedPositionsHistory, okxPairs]);

    const pairOptions = useMemo(() => {
        const q = pairDraft.trim().toUpperCase();
        if (!pairTyped || !q) return suggestions;
        const hits = suggestions.filter((p) => p.includes(q));
        // names that start with the typed text first ("SO" -> SOL before DOGE-...), keeping volume order inside each group
        return [...hits.filter((p) => p.startsWith(q)), ...hits.filter((p) => !p.startsWith(q))];
    }, [suggestions, pairDraft, pairTyped]);
    const pairActive = Math.min(pairIdx, Math.max(pairOptions.length - 1, 0));

    const onPairKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!pairOpen) { setPairOpen(true); return; }
            const n = pairOptions.length;
            if (n) setPairIdx((pairActive + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (pairOpen && pairTyped && pairOptions[pairActive]) choosePair(pairOptions[pairActive]);
            else { commitPair(pairDraft); closePairList(); }
        } else if (e.key === "Escape") {
            setPairDraft(form.pair);
            closePairList();
        }
    };

    // Entry price from OKX's live ticker.
    const [priceBusy, setPriceBusy] = useState(false);
    const [priceError, setPriceError] = useState<string | null>(null);
    const fillLivePrice = async () => {
        setPriceBusy(true);
        setPriceError(null);
        try {
            const t = await api.getTicker(instId);
            const last = Number(t.last);
            if (!(Number.isFinite(last) && last > 0)) throw new Error("harga kosong");
            set("entry", priceString(last));
        } catch (e) {
            setPriceError(e instanceof Error ? `Harga live gagal dimuat: ${e.message.replace(/^API \d+:\s*/, "")}` : "Harga live gagal dimuat");
        } finally {
            setPriceBusy(false);
        }
    };

    const entry = parseInput(form.entry);
    const cur = useCurrency();
    const { fmt, kursLive, kursState, kursAt, kursSource, kursError } = cur;
    const idr = showsIdr(cur.money);
    // The rate field is a draft while typing: a half-typed "165" must not be pushed into the global rate.
    const [kursDraft, setKursDraft] = useState<string | null>(null);
    const kursShown = kursDraft ?? String(Math.round(cur.kurs ?? cur.manual));
    const coin = pair.split("-")[0];
    const verdict = !r ? null : r.problems.length ? "bad" : r.rr < 1 ? "warn" : "ok";

    // Copy the plan as plain text, to paste into notes or read while placing the order in OKX.
    const [copied, setCopied] = useState<"ok" | "err" | null>(null);
    const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => {
        if (copyTimer.current) clearTimeout(copyTimer.current);
    }, []);
    const copySummary = async () => {
        if (!r) return;
        const text = [
            `${instId.replace("-SWAP", "")} ${form.side} ${leverage}x`,
            `Entry ${price(entry)} · SL ${price(r.sl)} (${pct(r.slDist)}) · TP ${price(r.tp)} (${pct(r.tpDist)})`,
            // The order form on the exchange takes USDT, so the copied plan always carries it; the chosen currency follows in brackets.
            `Size ${usd(r.notional)}${idr ? ` (≈ ${fmt(r.notional)})` : ""} (${coinAmount(r.sizeCoin)} ${coin}) · Margin ${usd(r.margin)}${idr ? ` (≈ ${fmt(r.margin)})` : ""}`,
            `Rugi di SL -${fmt(r.loss)} · Untung di TP +${fmt(r.gain)} · R:R ${ratio(r.rr)}`,
        ].join("\n");
        try {
            await navigator.clipboard.writeText(text);
            setCopied("ok");
        } catch {
            setCopied("err"); // clipboard blocked (permissions / insecure context)
        }
        if (copyTimer.current) clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(null), 2200);
    };

    return (
        <section className="card pcm" aria-labelledby="pcm-title">
            <div className="card-header">
                <span className="card-title" id="pcm-title">Kalkulator posisi</span>
            </div>
            <p className="pcm-sub">Rugi di SL pas di batas yang lu tentuin. Cuma hitungan — order tetap dipasang manual di OKX.</p>

            <div className="pcm-inputs">
                <div className="pc-field">
                    <span id={`${pairListId}-label`}>Pair (perpetual)</span>
                    <div className="pc-combo">
                        <input role="combobox" aria-labelledby={`${pairListId}-label`} aria-expanded={pairOpen}
                               aria-controls={pairListId} aria-autocomplete="list"
                               aria-activedescendant={pairOpen && pairOptions.length ? `${pairListId}-${pairActive}` : undefined}
                               value={pairDraft} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                               placeholder={DEFAULT_PAIR}
                               onFocus={(e) => { setPairOpen(true); e.currentTarget.select(); }}
                               onClick={() => setPairOpen(true)}
                               onChange={(e) => {
                                   setPairDraft(e.target.value.toUpperCase());
                                   setPairTyped(true);
                                   setPairIdx(0);
                                   setPairOpen(true);
                               }}
                               onBlur={() => { commitPair(pairDraft); closePairList(); }}
                               onKeyDown={onPairKeyDown} />
                        <button type="button" className="pc-combo-btn" tabIndex={-1} aria-label="Pilih pair"
                                aria-expanded={pairOpen}
                                onMouseDown={(e) => {
                                    // keep the input's focus (so blur does not fire first) and toggle the list
                                    e.preventDefault();
                                    if (pairOpen) closePairList();
                                    else { setPairOpen(true); e.currentTarget.parentElement?.querySelector("input")?.focus(); }
                                }}>▾</button>
                        {pairOpen && (
                            <ul id={pairListId} role="listbox" className="pc-combo-list" aria-label="Saran pair">
                                {pairOptions.map((p, i) => (
                                    <li key={p} id={`${pairListId}-${i}`} role="option" aria-selected={p === form.pair}
                                        className={`${i === pairActive ? "active" : ""} ${p === form.pair ? "current" : ""}`}
                                        onMouseDown={(e) => { e.preventDefault(); choosePair(p); }}
                                        onMouseEnter={() => setPairIdx(i)}>
                                        {p}{p === form.pair && <span className="pc-combo-on">dipakai</span>}
                                    </li>
                                ))}
                                {pairOptions.length === 0 && (
                                    <li className="pc-combo-empty" aria-disabled="true">
                                        Enter buat pakai &quot;{pairDraft.trim()}&quot;
                                    </li>
                                )}
                            </ul>
                        )}
                    </div>
                </div>

                <label className="pc-field">
                    <span className="pc-label-row">
                        Modal (USDT)
                        {hasLive && (
                            <button type="button" className={`pc-chip ${form.syncEquity ? "active" : ""}`}
                                    onClick={() => update({ syncEquity: !form.syncEquity, equity: form.equity || liveEquity.toFixed(2) })}
                                    title="Ikutin equity wallet aktif (BALANCE di navbar)">
                                {form.syncEquity ? "● Saldo live" : "○ Saldo live"}
                            </button>
                        )}
                    </span>
                    <input inputMode="decimal" value={form.syncEquity && hasLive ? liveEquity.toFixed(2) : form.equity}
                           onChange={(e) => update({ syncEquity: false, equity: e.target.value })} placeholder="mis. 120" />
                </label>
                <div className="pc-row">
                    <label className="pc-field grow">
                        <span>Batas rugi (%)</span>
                        <input inputMode="decimal" value={form.risk} onChange={(e) => set("risk", e.target.value)} />
                    </label>
                    <label className="pc-field grow">
                        <span>Leverage (x)</span>
                        <input inputMode="decimal" value={form.leverage} onChange={(e) => set("leverage", e.target.value)} />
                    </label>
                </div>

                <div className="pc-side" role="radiogroup" aria-label="Arah posisi">
                    {(["LONG", "SHORT"] as CalcSide[]).map((s) => (
                        <button key={s} type="button" role="radio" aria-checked={form.side === s}
                                className={`${s.toLowerCase()} ${form.side === s ? "active" : ""}`} onClick={() => set("side", s)}>
                            {s === "LONG" ? "▲ Long" : "▼ Short"}
                        </button>
                    ))}
                </div>

                <label className="pc-field">
                    <span className="pc-label-row">
                        Harga entry {coin}
                        <button type="button" className="pc-chip" onClick={() => void fillLivePrice()} disabled={priceBusy}
                                title="Isi dengan harga terakhir dari OKX">
                            {priceBusy ? "…" : "↻ Harga live"}
                        </button>
                    </span>
                    <input inputMode="decimal" value={form.entry} onChange={(e) => set("entry", e.target.value)} placeholder="mis. 65000" />
                    {priceError && <span className="pc-error" role="alert">{priceError}</span>}
                </label>

                <div className="pc-group">
                    <span className="pc-group-title">Stop loss</span>
                    <div className="pc-seg" role="group" aria-label="Cara menentukan stop loss">
                        <button type="button" className={form.slMode === "budget" ? "active" : ""} aria-pressed={form.slMode === "budget"}
                                onClick={() => set("slMode", "budget")}>Belum tahu</button>
                        <button type="button" className={form.slMode === "chart" ? "active" : ""} aria-pressed={form.slMode === "chart"}
                                onClick={() => set("slMode", "chart")}>Sudah tahu</button>
                    </div>
                    {form.slMode === "budget" ? (
                        <label className="pc-field">
                            <span className="pc-label-row">
                                Ukuran posisi (× modal)
                                <span className="pc-presets">
                                    {MULTIPLE_PRESETS.map((v) => (
                                        <button key={v} type="button" className={parseInput(form.multiple) === Number(v) ? "active" : ""}
                                                onClick={() => set("multiple", v)}>{v}×</button>
                                    ))}
                                </span>
                            </span>
                            <input inputMode="decimal" value={form.multiple} onChange={(e) => set("multiple", e.target.value)} />
                        </label>
                    ) : (
                        <label className="pc-field">
                            <span>Harga SL</span>
                            <input inputMode="decimal" value={form.slPrice} onChange={(e) => set("slPrice", e.target.value)}
                                   placeholder={form.side === "SHORT" ? "di atas entry" : "di bawah entry"} />
                        </label>
                    )}
                </div>

                <div className="pc-group">
                    <span className="pc-group-title">Take profit</span>
                    <div className="pc-seg" role="group" aria-label="Cara menentukan take profit">
                        <button type="button" className={form.tpMode === "price" ? "active" : ""} aria-pressed={form.tpMode === "price"}
                                onClick={() => set("tpMode", "price")}>Harga TP</button>
                        <button type="button" className={form.tpMode === "rr" ? "active" : ""} aria-pressed={form.tpMode === "rr"}
                                onClick={() => set("tpMode", "rr")}>Target R:R</button>
                    </div>
                    {form.tpMode === "price" ? (
                        <label className="pc-field">
                            <span>Harga TP</span>
                            <input inputMode="decimal" value={form.tpPrice} onChange={(e) => set("tpPrice", e.target.value)}
                                   placeholder={form.side === "SHORT" ? "di bawah entry" : "di atas entry"} />
                        </label>
                    ) : (
                        <label className="pc-field">
                            <span className="pc-label-row">
                                Target R:R (1 : …)
                                <span className="pc-presets">
                                    {RR_PRESETS.map((v) => (
                                        <button key={v} type="button" className={parseInput(form.rr) === Number(v) ? "active" : ""}
                                                onClick={() => set("rr", v)}>1:{v}</button>
                                    ))}
                                </span>
                            </span>
                            <input inputMode="decimal" value={form.rr} onChange={(e) => set("rr", e.target.value)} />
                        </label>
                    )}
                </div>
            </div>

            <div className="pcm-result" aria-live="polite">
                {!outcome.ok ? (
                    <div className="pc-empty">{outcome.errors[0]}</div>
                ) : r && (
                    <>
                        <div className={`pc-verdict ${verdict}`}>
                            {verdict === "ok" && <b>Hitungan aman</b>}
                            {verdict === "warn" && <b>Pertimbangkan skip</b>}
                            {verdict === "bad" && <b>Jangan dulu</b>}
                            {verdict === "warn" && <span>Potensi untung lebih kecil dari rugi.</span>}
                            {r.problems.map((p) => <span key={p}>{p}</span>)}
                        </div>

                        <dl className="pc-grid">
                            <div className="hl"><dt>Margin</dt><dd>{fmt(r.margin)}{idr && <small>{usd(r.margin)}</small>}</dd></div>
                            <div className="hl"><dt>Size</dt><dd>{fmt(r.notional)}<small>{idr ? `${usd(r.notional)} · ` : ""}{coinAmount(r.sizeCoin)} {coin}</small></dd></div>
                            <div><dt>Stop loss</dt><dd className="neg">{price(r.sl)}<small>{pct(r.slDist)}</small></dd></div>
                            <div><dt>Take profit</dt><dd className="pos">{price(r.tp)}<small>{pct(r.tpDist)}</small></dd></div>
                        </dl>

                        <dl className="pcm-lines">
                            <div><dt>Rugi di SL (sudah fee)</dt><dd className="neg">-{fmt(r.loss)}</dd></div>
                            <div><dt>Untung di TP (setelah fee)</dt><dd className="pos">+{fmt(r.gain)}</dd></div>
                            <div><dt>R:R</dt><dd>{ratio(r.rr)}</dd></div>
                            <div title={model.tiersLoaded ? "Maintenance margin dari tier margin OKX untuk ukuran posisi ini." : "Tier OKX belum tersedia: pakai MMR 0,5% tetap."}>
                                <dt>Likuidasi{model.tiersLoaded ? " (tier OKX)" : " (perkiraan)"}</dt>
                                <dd>{price(r.liq)} <small>MMR {pct(r.mmr)}{r.maxLever ? ` · maks ${r.maxLever}×` : ""}</small></dd>
                            </div>
                            <div title={model.fees.source === "okx" ? "Tarif akun OKX untuk wallet ini." : "Tarif default OKX regular (akun belum terbaca)."}>
                                <dt>Fee</dt>
                                <dd>{pct(model.fees.cost.taker)} masuk &amp; SL · {pct(model.fees.cost.maker)} TP <small>{model.fees.source === "okx" ? "tarif akun" : "default regular"}</small></dd>
                            </div>
                        </dl>
                    </>
                )}
            </div>

            <div className="pcm-foot">
                <div className="pcm-kurs-box">
                    <div className="pcm-kurs-row">
                        <label className="pcm-kurs">
                            <span>Kurs USDT</span>
                            <input inputMode="decimal" value={kursShown}
                                   onChange={(e) => {
                                       setKursDraft(e.target.value);
                                       const n = parseInput(e.target.value);
                                       if (Number.isFinite(n)) setKursManual(n); // typing a rate turns "live" off
                                   }}
                                   onBlur={() => setKursDraft(null)}
                                   aria-label="Kurs 1 USDT dalam rupiah" />
                        </label>
                        <button type="button" className={`pc-chip ${kursLive ? "active" : ""}`} aria-pressed={kursLive}
                                onClick={() => { setKursDraft(null); setKursLive(!kursLive); }}
                                title="Ikutin kurs USDT/IDR Indodax, diperbarui tiap menit">
                            {kursLive ? "● Kurs live" : "○ Kurs live"}
                        </button>
                    </div>
                    {kursState === "ok" && kursAt !== undefined && (kursSource === "coinbase" ? (
                        <span className="pcm-kurs-note warn" title="Indodax tidak bisa dijangkau. Kurs cadangan dari Coinbase bisa beda 1-3% dari harga Indodax.">
                            Cadangan Coinbase (perkiraan, Indodax gagal) · {clock(kursAt)}
                        </span>
                    ) : (
                        <span className="pcm-kurs-note">Indodax USDT/IDR · {clock(kursAt)}</span>
                    ))}
                    {kursState === "loading" && <span className="pcm-kurs-note">Memuat kurs live…</span>}
                    {kursState === "error" && (
                        <span className="pcm-kurs-note err" role="alert">Kurs live gagal dimuat, pakai angka terakhir{kursError ? ` (${kursError})` : ""}</span>
                    )}
                </div>
                <div className="pcm-actions">
                    <button type="button" className="pcm-btn ghost" onClick={reset}>Reset</button>
                    <button type="button" className={`pcm-btn ${form.side.toLowerCase()}`} onClick={() => void copySummary()}
                            disabled={!r || r.problems.length > 0}>
                        {copied === "ok" ? "Tersalin ✓" : copied === "err" ? "Gagal menyalin" : "Salin ringkasan"}
                    </button>
                </div>
            </div>
        </section>
    );
}

export default PositionCalculator;
