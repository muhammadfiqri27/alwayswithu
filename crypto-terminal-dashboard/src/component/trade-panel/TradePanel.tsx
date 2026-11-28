import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { fetchActiveOrders, fetchActivePosition } from "../../store/slices/WebSocketSlice";
import { newClientOrderId, tradingApi, TradingApiError } from "../../services/tradingApi";
import type {
    ChecklistSubmission,
    MarginMode,
    OrderDraft,
    OrderResult,
    OrderSide,
    OrderType,
    PlaceOrderInput,
    PreviewResponse,
    SizeUnit,
    TradingStatus,
} from "../../services/tradingTypes";
import { APP_CONFIG } from "../../config/AppConfig";
import "../../style/TradePanel.scss";

const num = (v: string): number | null => {
    if (v.trim() === "") return null;
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
};

const usd = (v: number | null | undefined) =>
    v === null || v === undefined ? "—" : `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmt = (v: number | null | undefined, digits = 8) =>
    v === null || v === undefined ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: digits });

/** What the Trade page needs to know about the form while the user types. */
export interface OrderFormState {
    instId: string;
    side: OrderSide;
    orderType: OrderType;
    /** Limit price (null for market or when not a valid number yet). */
    price: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    /** Complete, valid order — null while the form is incomplete. */
    draft: OrderDraft | null;
}

/** Values the Trade page's position calculator copies into the ticket. */
export interface OrderPrefill {
    /** Changes on every fill, so the same values can be applied twice. */
    id: number;
    side: OrderSide;
    /** Limit price (the planned entry). */
    price: string;
    /** Notional in USDT. */
    sizeUsdt: string;
    leverage: number;
    stopLoss: string;
    takeProfit: string;
}

interface Props {
    /** The checklist as filled in on the Trade page; sent with preview + place. */
    checklist: ChecklistSubmission;
    /** null = checklist complete; otherwise why the order button is locked. */
    checklistBlocker: string | null;
    /** Stable callback (e.g. a state setter): called when the form changes. */
    onFormChange: (state: OrderFormState) => void;
    /** Called after OKX accepted an order (the page resets the checklist). */
    onPlaced: () => void;
    /** Latest values from the position calculator; applied once per id. */
    prefill?: OrderPrefill | null;
    /** Opens the position calculator dialog (button hidden when not given). */
    onOpenCalculator?: () => void;
}

const validNum = (v: string): number | null => {
    const n = num(v);
    return n === null || Number.isNaN(n) || n <= 0 ? null : n;
};

/**
 * Order ticket for the Trade tab. Every order goes: checklist → form → server
 * preview (validation + sizing + checklist) → confirmation modal → place. The
 * server re-validates everything on place, so this UI is a convenience, not
 * the safety boundary.
 */
function TradePanel({ checklist, checklistBlocker, onFormChange, onPlaced, prefill = null, onOpenCalculator }: Props) {
    const dispatch = useDispatch<AppDispatch>();
    const [status, setStatus] = useState<TradingStatus | null>(null);
    const [statusError, setStatusError] = useState<string | null>(null);

    const [instId, setInstId] = useState(APP_CONFIG.defaultInstId);
    const [side, setSide] = useState<OrderSide>("LONG");
    const [orderType, setOrderType] = useState<OrderType>("MARKET");
    const [price, setPrice] = useState("");
    const [size, setSize] = useState("");
    const [sizeUnit, setSizeUnit] = useState<SizeUnit>("USDT");
    const [leverage, setLeverage] = useState(5);
    const [marginMode, setMarginMode] = useState<MarginMode>("ISOLATED");
    const [stopLoss, setStopLoss] = useState("");
    const [takeProfit, setTakeProfit] = useState("");

    const [formError, setFormError] = useState<string | null>(null);
    const [reviewing, setReviewing] = useState(false);
    const [ticket, setTicket] = useState<{ input: PlaceOrderInput; preview: PreviewResponse } | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [liveAck, setLiveAck] = useState(false);
    const [result, setResult] = useState<OrderResult | null>(null);
    const [haltBusy, setHaltBusy] = useState(false);

    const loadStatus = useCallback(() => {
        tradingApi.status()
            .then((s) => {
                setStatus(s);
                setStatusError(null);
            })
            .catch((e: unknown) => setStatusError(e instanceof Error ? e.message : "Gagal memuat status trading"));
    }, []);

    useEffect(() => {
        loadStatus();
    }, [loadStatus]);

    const instruments = status?.limits?.allowedInstIds?.length ? status.limits.allowedInstIds : [APP_CONFIG.defaultInstId];

    // Follow the navbar pair filter when that pair is tradable. Adjusted during
    // render (React's "storing info from previous renders" pattern), not in an
    // effect; an untradable pair is retried once the allowlist (status) loads.
    const pairFilter = useSelector((s: RootState) => s.pairFilter.pair);
    const [syncedPair, setSyncedPair] = useState<string | null>(null);
    const pairInstId = pairFilter ? `${pairFilter}-SWAP` : null;
    const pairTradable = pairInstId !== null && instruments.includes(pairInstId);
    if (pairFilter !== syncedPair && (pairFilter === null || pairTradable)) {
        setSyncedPair(pairFilter);
        if (pairInstId && pairTradable) setInstId(pairInstId);
    }
    const maxLev = status?.limits?.maxLeverage ?? 10;

    // Apply a calculator fill once per id (same render-time pattern as the pair
    // sync above). It only edits the form: review + confirmation still apply.
    const [appliedPrefillId, setAppliedPrefillId] = useState<number | null>(null);
    if (prefill && prefill.id !== appliedPrefillId) {
        setAppliedPrefillId(prefill.id);
        setSide(prefill.side);
        setOrderType("LIMIT");
        setPrice(prefill.price);
        setSize(prefill.sizeUsdt);
        setSizeUnit("USDT");
        setLeverage(Math.min(Math.max(1, prefill.leverage), maxLev));
        setMarginMode("ISOLATED");
        setStopLoss(prefill.stopLoss);
        setTakeProfit(prefill.takeProfit);
        setFormError(null);
        setResult(null);
    }

    const buildDraft = (): OrderDraft | string => {
        const s = num(size);
        if (s === null || Number.isNaN(s) || s <= 0) return "Size harus angka > 0";
        const p = num(price);
        if (orderType === "LIMIT" && (p === null || Number.isNaN(p) || p <= 0)) return "Harga limit harus angka > 0";
        const sl = num(stopLoss);
        const tp = num(takeProfit);
        if (Number.isNaN(sl) || (sl !== null && sl <= 0)) return "Stop loss harus angka > 0";
        if (Number.isNaN(tp) || (tp !== null && tp <= 0)) return "Take profit harus angka > 0";
        return {
            instId,
            side,
            orderType,
            size: s,
            sizeUnit,
            price: orderType === "LIMIT" ? p : null,
            leverage,
            marginMode,
            stopLoss: sl,
            takeProfit: tp,
        };
    };

    // Report the form to the page (chart lines + live checklist preview). Keyed
    // by value, so the parent is only notified when something actually changed.
    const built = buildDraft();
    const formKey = JSON.stringify({
        instId, side, orderType,
        price: orderType === "LIMIT" ? validNum(price) : null,
        stopLoss: validNum(stopLoss),
        takeProfit: validNum(takeProfit),
        draft: typeof built === "string" ? null : built,
    });
    useEffect(() => {
        onFormChange(JSON.parse(formKey) as OrderFormState);
    }, [formKey, onFormChange]);

    const review = async (e: FormEvent) => {
        e.preventDefault();
        setFormError(null);
        setResult(null);
        if (checklistBlocker) {
            setFormError(checklistBlocker);
            return;
        }
        const draft = buildDraft();
        if (typeof draft === "string") {
            setFormError(draft);
            return;
        }
        // One id per ticket: re-sending the same ticket can never create a second order.
        const input: PlaceOrderInput = { ...draft, clientOrderId: newClientOrderId(), checklist };
        setReviewing(true);
        try {
            const preview = await tradingApi.preview(input);
            setLiveAck(false);
            setTicket({ input, preview });
        } catch (err) {
            setFormError(err instanceof TradingApiError && err.errors.length ? err.errors.join("; ") : (err as Error).message);
        } finally {
            setReviewing(false);
        }
    };

    const submit = async () => {
        if (!ticket) return;
        setSubmitting(true);
        try {
            const r = await tradingApi.place(ticket.input);
            setResult(r);
            setTicket(null);
            if (r.status === "ACCEPTED") {
                setSize("");
                setPrice("");
                onPlaced();
            }
        } catch (err) {
            setResult({
                clientOrderId: ticket.input.clientOrderId,
                status: "REJECTED",
                exchangeOrderId: null,
                message: err instanceof TradingApiError && err.errors.length ? err.errors.join("; ") : (err as Error).message,
                simulated: ticket.preview.simulated,
                plan: null,
            });
            setTicket(null);
        } finally {
            setSubmitting(false);
            dispatch(fetchActiveOrders());
            dispatch(fetchActivePosition());
            loadStatus();
        }
    };

    const toggleHalt = async () => {
        if (!status) return;
        setHaltBusy(true);
        try {
            setStatus(await tradingApi.setHalted(!status.halted, status.halted ? undefined : "Kill switch manual dari tab Trade"));
        } catch (err) {
            setStatusError((err as Error).message);
        } finally {
            setHaltBusy(false);
        }
    };

    const plan = ticket?.preview.plan;
    const evaluation = ticket?.preview.checklist ?? null;

    return (
        <section className="card trade-panel" aria-labelledby="tp-title">
            <div className="card-header">
                <span className="card-title" id="tp-title">Order</span>
                <div className="tp-header-right">
                    {onOpenCalculator && (
                        <button type="button" className="tp-calc" onClick={onOpenCalculator} aria-haspopup="dialog"
                                title="Hitung size, SL dan TP dari batas rugi">
                            ⊞ Kalkulator
                        </button>
                    )}
                    {status && (
                        <span className={`tp-mode ${status.simulated ? "demo" : "live"}`}
                              title={status.simulated ? "OKX Demo Trading — uang virtual" : "Akun OKX LIVE — uang asli"}>
                            {status.simulated ? "DEMO" : "LIVE"}
                        </span>
                    )}
                    {status?.enabled && (
                        <button type="button" className={`tp-kill ${status.halted ? "engaged" : ""}`}
                                onClick={toggleHalt} disabled={haltBusy}
                                title={status.halted ? "Lepas kill switch" : "Blokir semua order baru"}>
                            {status.halted ? "▶ Resume" : "■ Kill switch"}
                        </button>
                    )}
                </div>
            </div>

            {statusError && <div className="tp-banner err">{statusError}</div>}
            {status && !status.canTrade && <div className="tp-banner warn">{status.blockedReason}</div>}

            <form className="tp-form" onSubmit={review} noValidate>
                <div className="tp-row">
                    <select value={instId} onChange={(e) => setInstId(e.target.value)} aria-label="Pair">
                        {instruments.map((i) => <option key={i} value={i}>{i.replace("-SWAP", "")}</option>)}
                    </select>
                    <div className="tp-seg" role="group" aria-label="Tipe order">
                        {(["MARKET", "LIMIT"] as OrderType[]).map((t) => (
                            <button key={t} type="button" className={orderType === t ? "active" : ""} onClick={() => setOrderType(t)}>
                                {t === "MARKET" ? "Market" : "Limit"}
                            </button>
                        ))}
                    </div>
                </div>
                {pairFilter && status && !pairTradable && (
                    <div className="tp-pair-note">
                        Filter {pairFilter} aktif, tapi pair ini tidak ada di daftar yang diizinkan (APP_TRADING_ALLOWED_INST_IDS).
                    </div>
                )}

                <div className="tp-side" role="radiogroup" aria-label="Side">
                    {(["LONG", "SHORT"] as OrderSide[]).map((s) => (
                        <button key={s} type="button" role="radio" aria-checked={side === s}
                                className={`${s.toLowerCase()} ${side === s ? "active" : ""}`} onClick={() => setSide(s)}>
                            {s === "LONG" ? "▲ Long" : "▼ Short"}
                        </button>
                    ))}
                </div>

                {orderType === "LIMIT" && (
                    <label className="tp-field">
                        <span>Harga limit</span>
                        <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
                    </label>
                )}

                <label className="tp-field">
                    <span className="tp-label-row">
                        Size
                        <span className="tp-unit">
                            {(["USDT", "COIN"] as SizeUnit[]).map((u) => (
                                <button key={u} type="button" className={sizeUnit === u ? "active" : ""} onClick={() => setSizeUnit(u)}>
                                    {u === "USDT" ? "USDT" : instId.split("-")[0]}
                                </button>
                            ))}
                        </span>
                    </span>
                    <input inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)}
                           placeholder={sizeUnit === "USDT" ? "Notional, mis. 200" : "mis. 0.005"} />
                </label>

                <div className="tp-row">
                    <label className="tp-field grow">
                        <span>Leverage <b>{leverage}x</b></span>
                        <input type="range" min={1} max={maxLev} value={Math.min(leverage, maxLev)}
                               onChange={(e) => setLeverage(Number(e.target.value))} />
                    </label>
                    <div className="tp-seg vertical" role="group" aria-label="Margin mode">
                        {(["ISOLATED", "CROSS"] as MarginMode[]).map((m) => (
                            <button key={m} type="button" className={marginMode === m ? "active" : ""} onClick={() => setMarginMode(m)}>
                                {m === "ISOLATED" ? "Isolated" : "Cross"}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="tp-row">
                    <label className="tp-field grow">
                        <span>Stop loss{status?.limits?.requireStopLoss ? " *" : ""}</span>
                        <input inputMode="decimal" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} />
                    </label>
                    <label className="tp-field grow">
                        <span>Take profit</span>
                        <input inputMode="decimal" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} />
                    </label>
                </div>

                {formError && <div className="tp-banner err" role="alert">{formError}</div>}

                <button type="submit" className={`tp-review ${side.toLowerCase()}`}
                        disabled={reviewing || !status || checklistBlocker !== null}
                        aria-describedby={checklistBlocker ? "tp-lock" : undefined}>
                    {reviewing ? "Mengecek…" : checklistBlocker ? "🔒 Checklist belum lengkap" : `Review ${side === "LONG" ? "Long" : "Short"}`}
                </button>
                {checklistBlocker && <p className="tp-lock" id="tp-lock">{checklistBlocker}</p>}
                {status?.limits && (
                    <p className="tp-limits">
                        {status.limits.maxOrderNotionalUsd > 0 ? `Maks ${usd(status.limits.maxOrderNotionalUsd)}/order` : "Tanpa batas notional"} · {status.limits.maxLeverage}x
                        {status.limits.maxRiskUsd > 0 ? ` · risk ${usd(status.limits.maxRiskUsd)}` : ""}
                    </p>
                )}
            </form>

            {result && (
                <div className={`tp-result ${result.status.toLowerCase()}`} role="status">
                    <b>{result.status === "ACCEPTED" ? "Order terkirim" : result.status === "UNKNOWN" ? "Status tidak pasti" : "Order ditolak"}</b>
                    <span>{result.message}</span>
                    {result.exchangeOrderId && <span className="tp-mono">ordId {result.exchangeOrderId}</span>}
                    <button type="button" className="tp-dismiss" onClick={() => setResult(null)} aria-label="Tutup">✕</button>
                </div>
            )}

            {ticket && (
                <div className="tp-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !submitting && setTicket(null)}>
                    <div className="tp-modal" role="dialog" aria-modal="true" aria-labelledby="tp-confirm-title">
                        <header>
                            <h2 id="tp-confirm-title">Konfirmasi order</h2>
                            <span className={`tp-mode ${ticket.preview.simulated ? "demo" : "live"}`}>
                                {ticket.preview.simulated ? "DEMO" : "LIVE"}
                            </span>
                        </header>

                        {plan && (
                            <dl className="tp-summary">
                                <div><dt>Pair</dt><dd>{plan.instId.replace("-SWAP", "")}</dd></div>
                                <div><dt>Side</dt><dd className={plan.side === "LONG" ? "pos" : "neg"}>{plan.side} · {plan.leverage}x {plan.marginMode.toLowerCase()}</dd></div>
                                <div><dt>Tipe</dt><dd>{plan.orderType === "MARKET" ? "Market (estimasi harga)" : "Limit"}</dd></div>
                                <div><dt>Harga</dt><dd>{fmt(plan.entryPrice)}</dd></div>
                                <div><dt>Size</dt><dd>{fmt(plan.sizeCoin)} {plan.instId.split("-")[0]} ({fmt(plan.contracts)} kontrak)</dd></div>
                                <div><dt>Notional</dt><dd>{usd(plan.notionalUsd)}</dd></div>
                                <div><dt>Margin</dt><dd>{usd(plan.marginUsd)}</dd></div>
                                <div><dt>Stop loss</dt><dd>{fmt(plan.stopLoss)}</dd></div>
                                <div><dt>Take profit</dt><dd>{fmt(plan.takeProfit)}</dd></div>
                                <div><dt>Risk ke SL</dt><dd className="neg">{plan.riskUsd !== null ? `-${usd(plan.riskUsd)}` : "—"}</dd></div>
                                <div><dt>Reward ke TP</dt><dd className="pos">{plan.rewardUsd !== null ? `+${usd(plan.rewardUsd)}` : "—"}</dd></div>
                                <div><dt>R:R</dt><dd>{plan.plannedRiskReward !== null ? `1 : ${plan.plannedRiskReward}` : "—"}</dd></div>
                            </dl>
                        )}

                        {evaluation && (
                            <section className="tp-check" aria-label="Checklist pra-trade">
                                <h3>
                                    Checklist {evaluation.items.filter((i) => i.passed).length}/{evaluation.items.length}
                                    <span className={evaluation.complete ? "pos" : "neg"}>{evaluation.complete ? "lengkap" : "belum lengkap"}</span>
                                </h3>
                                <ul>
                                    {evaluation.items.map((i, idx) => (
                                        <li key={i.itemId ?? idx} className={i.passed ? "ok" : "bad"}>
                                            <span aria-hidden="true">{i.passed ? "✓" : "✗"}</span>
                                            <span>{i.label}{i.detail && <small> · {i.detail}</small>}</span>
                                        </li>
                                    ))}
                                </ul>
                                <p className="tp-reason"><b>Alasan entry:</b> {checklist.entryReason.trim() || "—"}</p>
                            </section>
                        )}

                        {ticket.preview.errors.length > 0 && (
                            <ul className="tp-list err">{ticket.preview.errors.map((m) => <li key={m}>{m}</li>)}</ul>
                        )}
                        {ticket.preview.blockedReason && (
                            <ul className="tp-list err"><li>{ticket.preview.blockedReason}</li></ul>
                        )}
                        {ticket.preview.warnings.length > 0 && (
                            <ul className="tp-list warn">{ticket.preview.warnings.map((m) => <li key={m}>{m}</li>)}</ul>
                        )}

                        {!ticket.preview.simulated && ticket.preview.canSubmit && (
                            <label className="tp-ack">
                                <input type="checkbox" checked={liveAck} onChange={(e) => setLiveAck(e.target.checked)} />
                                Saya paham ini akun <b>LIVE</b> dan memakai uang asli.
                            </label>
                        )}

                        <footer>
                            <button type="button" className="tp-btn ghost" onClick={() => setTicket(null)} disabled={submitting}>Batal</button>
                            <button type="button" className={`tp-btn ${ticket.input.side.toLowerCase()}`}
                                    disabled={!ticket.preview.canSubmit || submitting || (!ticket.preview.simulated && !liveAck)}
                                    onClick={submit}>
                                {submitting ? "Mengirim…" : `Kirim ${ticket.input.side}`}
                            </button>
                        </footer>
                    </div>
                </div>
            )}
        </section>
    );
}

export default TradePanel;
