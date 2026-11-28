import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { tradingApi } from "../../services/tradingApi";
import type { TradingLimits } from "../../services/tradingTypes";
import type { OrderPrefill } from "../trade-panel/TradePanel";
import { calcPosition, parseInput, priceString, type CalcSide, type SlMode, type TpMode } from "./positionCalc";
import "../../style/PositionCalculator.scss";

const STORAGE_KEY = "positionCalc.v1";
/** Maintenance margin rate for the liquidation estimate (rough; OKX tiers differ per pair and size). */
const MMR = 0.005;
const MULTIPLE_PRESETS = ["1", "1.5", "2", "3"];
const RR_PRESETS = ["1.5", "2", "3"];

interface Saved {
    syncEquity: boolean;
    equity: string;
    risk: string;
    leverage: string;
    side: CalcSide;
    entry: string;
    slMode: SlMode;
    multiple: string;
    slPrice: string;
    tpMode: TpMode;
    tpPrice: string;
    rr: string;
    kurs: string;
}

const DEFAULTS: Saved = {
    syncEquity: true, equity: "", risk: "5", leverage: "10", side: "SHORT", entry: "",
    slMode: "budget", multiple: "1", slPrice: "", tpMode: "price", tpPrice: "", rr: "2", kurs: "16500",
};

function loadSaved(): Saved {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Saved>) } : DEFAULTS;
    } catch {
        return DEFAULTS; // storage unavailable or corrupt: start from defaults
    }
}

const usd = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const idr = (v: number) => `Rp${Math.round(v).toLocaleString("id-ID")}`;
const pct = (v: number) => `${(v * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
const price = (v: number) => {
    const a = Math.abs(v);
    return v.toLocaleString("en-US", { maximumFractionDigits: a >= 100 ? 2 : a >= 1 ? 4 : 6 });
};
const ratio = (v: number) => `1 : ${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

interface Props {
    /** Pair currently selected in the order ticket. */
    instId: string;
    onClose: () => void;
    /** Fills the order ticket; the user still reviews and confirms there. */
    onFill: (prefill: OrderPrefill) => void;
}

/**
 * Position size calculator in a dialog, opened from the order ticket. Works out
 * margin, size, SL and TP so a stop-out loses exactly the chosen % of equity,
 * then copies the result into the ticket. Nothing is sent to the exchange here.
 */
function PositionCalculator({ instId, onClose, onFill }: Props) {
    const [form, setForm] = useState<Saved>(loadSaved);
    const set = <K extends keyof Saved>(key: K, value: Saved[K]) => setForm((f) => ({ ...f, [key]: value }));

    useEffect(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
        } catch {
            // storage unavailable: the calculator still works for this session
        }
    }, [form]);

    // Focus the first field on open and give focus back to the trigger on close.
    // Esc closes; the latest onClose is read through a ref so a new callback from
    // the parent doesn't re-run the focus effect.
    const firstField = useRef<HTMLInputElement>(null);
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);
    useEffect(() => {
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        firstField.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onCloseRef.current();
        };
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
            previous?.focus();
        };
    }, []);

    // Equity of the active wallet, same source as the navbar BALANCE.
    const portfolio = useSelector((s: RootState) => s.ws.portfolio);
    const liveEquity = parseFloat(portfolio?.combinedEquityUsd ?? portfolio?.totalEq ?? "");
    const hasLive = Number.isFinite(liveEquity) && liveEquity > 0;
    const equity = form.syncEquity && hasLive ? liveEquity : parseInput(form.equity);

    const [limits, setLimits] = useState<TradingLimits | null>(null);
    useEffect(() => {
        let alive = true;
        tradingApi.status()
            .then((s) => alive && setLimits(s.limits))
            .catch(() => { /* limits only drive warnings; the order ticket shows status errors */ });
        return () => {
            alive = false;
        };
    }, []);

    const leverage = parseInput(form.leverage);
    const outcome = useMemo(() => calcPosition({
        side: form.side, equity, riskPct: parseInput(form.risk), leverage, entry: parseInput(form.entry),
        slMode: form.slMode, multiple: parseInput(form.multiple), slPrice: parseInput(form.slPrice),
        tpMode: form.tpMode, tpPrice: parseInput(form.tpPrice), rr: parseInput(form.rr), mmr: MMR,
    }), [form, equity, leverage]);

    const kurs = parseInput(form.kurs);
    const r = outcome.ok ? outcome.result : null;

    const limitWarnings: string[] = [];
    if (r && limits) {
        if (limits.maxLeverage > 0 && leverage > limits.maxLeverage) {
            limitWarnings.push(`Leverage di atas batas server (maks ${limits.maxLeverage}x). Order ticket dibatasi ke ${limits.maxLeverage}x, margin jadi ${usd(r.notional / limits.maxLeverage)}.`);
        }
        if (limits.maxOrderNotionalUsd > 0 && r.notional > limits.maxOrderNotionalUsd) {
            limitWarnings.push(`Size melebihi batas server ${usd(limits.maxOrderNotionalUsd)}/order.`);
        }
        if (limits.maxRiskUsd > 0 && r.loss > limits.maxRiskUsd) {
            limitWarnings.push(`Rugi di SL melebihi batas risk server ${usd(limits.maxRiskUsd)}.`);
        }
    }

    const verdict = !r ? null : r.problems.length ? "bad" : r.rr < 1 ? "warn" : "ok";
    const fillCount = useRef(0);
    const fill = () => {
        if (!r || r.problems.length) return;
        fillCount.current += 1;
        onFill({
            id: Date.now() + fillCount.current,
            side: form.side,
            price: priceString(parseInput(form.entry)),
            sizeUsdt: String(Number(r.notional.toFixed(2))),
            leverage: Math.max(1, Math.round(leverage)),
            stopLoss: priceString(r.sl),
            takeProfit: priceString(r.tp),
        });
        onClose();
    };

    const coin = instId.split("-")[0];
    const showIdr = Number.isFinite(kurs) && kurs > 0;

    return (
        <div className="pcm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div className="pcm" role="dialog" aria-modal="true" aria-labelledby="pcm-title">
                <header className="pcm-head">
                    <div>
                        <h2 id="pcm-title">Kalkulator posisi</h2>
                        <p>{instId.replace("-SWAP", "")} · rugi di SL pas di batas yang lu tentuin</p>
                    </div>
                    <button type="button" className="pcm-close" onClick={onClose} aria-label="Tutup">✕</button>
                </header>

                <div className="pcm-body">
                    <div className="pcm-inputs">
                        <label className="pc-field">
                            <span className="pc-label-row">
                                Modal (USDT)
                                {hasLive && (
                                    <button type="button" className={`pc-chip ${form.syncEquity ? "active" : ""}`}
                                            onClick={() => setForm((f) => ({ ...f, syncEquity: !f.syncEquity, equity: f.equity || liveEquity.toFixed(2) }))}
                                            title="Ikutin equity wallet aktif (BALANCE di navbar)">
                                        {form.syncEquity ? "● Saldo live" : "○ Saldo live"}
                                    </button>
                                )}
                            </span>
                            <input ref={firstField} inputMode="decimal" value={form.syncEquity && hasLive ? liveEquity.toFixed(2) : form.equity}
                                   onChange={(e) => setForm((f) => ({ ...f, syncEquity: false, equity: e.target.value }))} placeholder="mis. 120" />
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
                            <span>Harga entry {coin}</span>
                            <input inputMode="decimal" value={form.entry} onChange={(e) => set("entry", e.target.value)} placeholder="mis. 65000" />
                        </label>

                        <div className="pc-group">
                            <span className="pc-group-title">Stop loss</span>
                            <div className="pc-seg" role="group" aria-label="Cara menentukan stop loss">
                                <button type="button" className={form.slMode === "budget" ? "active" : ""} aria-pressed={form.slMode === "budget"}
                                        onClick={() => set("slMode", "budget")}>Belum tahu</button>
                                <button type="button" className={form.slMode === "chart" ? "active" : ""} aria-pressed={form.slMode === "chart"}
                                        onClick={() => set("slMode", "chart")}>Dari chart</button>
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
                                    <span>Harga SL dari chart</span>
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
                                    <div className="hl"><dt>Margin</dt><dd>{usd(r.margin)}</dd></div>
                                    <div className="hl"><dt>Size</dt><dd>{usd(r.notional)}</dd></div>
                                    <div><dt>Stop loss</dt><dd className="neg">{price(r.sl)}<small>{pct(r.slDist)}</small></dd></div>
                                    <div><dt>Take profit</dt><dd className="pos">{price(r.tp)}<small>{pct(r.tpDist)}</small></dd></div>
                                </dl>

                                <dl className="pcm-lines">
                                    <div><dt>Rugi di SL</dt><dd className="neg">-{usd(r.loss)}{showIdr && <small> ≈ {idr(r.loss * kurs)}</small>}</dd></div>
                                    <div><dt>Untung di TP</dt><dd className="pos">+{usd(r.gain)}{showIdr && <small> ≈ {idr(r.gain * kurs)}</small>}</dd></div>
                                    <div><dt>R:R</dt><dd>{ratio(r.rr)}</dd></div>
                                    <div><dt>Perkiraan likuidasi</dt><dd>{price(r.liq)}</dd></div>
                                </dl>

                                {limitWarnings.length > 0 && (
                                    <ul className="pc-limits">{limitWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
                                )}
                            </>
                        )}
                    </div>
                </div>

                <footer className="pcm-foot">
                    <label className="pcm-kurs">
                        <span>Kurs USDT</span>
                        <input inputMode="decimal" value={form.kurs} onChange={(e) => set("kurs", e.target.value)} aria-label="Kurs 1 USDT dalam rupiah" />
                    </label>
                    <div className="pcm-actions">
                        <button type="button" className="tp-btn ghost" onClick={onClose}>Batal</button>
                        <button type="button" className={`tp-btn ${form.side.toLowerCase()}`} onClick={fill} disabled={!r || r.problems.length > 0}>
                            Isi ke order ticket
                        </button>
                    </div>
                </footer>
            </div>
        </div>
    );
}

export default PositionCalculator;
