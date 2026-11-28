import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { toPair } from "../../utils/pair";
import { calcPosition, parseInput, type CalcOutcome, type CalcSide, type SlMode, type TpMode } from "./positionCalc";

const STORAGE_KEY = "positionCalc.v1";
/** Maintenance margin rate for the liquidation estimate (rough; OKX tiers differ per pair and size). */
export const MMR = 0.005;
export const DEFAULT_PAIR = "BTC-USDT";

/** Everything the user types in the calculator. Strings, because they are raw input fields. */
export interface CalcForm {
    /** Trade pair, canonical "BASE-QUOTE" (the instrument is "<pair>-SWAP"). */
    pair: string;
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

const DEFAULTS: CalcForm = {
    pair: DEFAULT_PAIR, syncEquity: true, equity: "", risk: "5", leverage: "10", side: "SHORT", entry: "",
    slMode: "budget", multiple: "1", slPrice: "", tpMode: "price", tpPrice: "", rr: "2", kurs: "16500",
};

/** Inputs are kept on this device only (numbers, nothing sensitive) so the phone remembers the last setup. */
function loadSaved(): CalcForm {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<CalcForm>) } : DEFAULTS;
    } catch {
        return DEFAULTS; // storage unavailable or corrupt: start from defaults
    }
}

/**
 * State + math of the position calculator. Nothing here talks to the exchange: it only reads the
 * live equity of the active wallet (same source as the navbar BALANCE).
 */
export function useCalculator() {
    const [form, setForm] = useState<CalcForm>(loadSaved);
    const set = <K extends keyof CalcForm>(key: K, value: CalcForm[K]) => setForm((f) => ({ ...f, [key]: value }));

    useEffect(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
        } catch {
            // storage unavailable: the calculator still works for this session
        }
    }, [form]);

    /** Changes several fields at once. */
    const update = (patch: Partial<CalcForm>) => setForm((f) => ({ ...f, ...patch }));

    /** Clears the numbers but keeps the pair and the exchange rate. */
    const reset = () => setForm((f) => ({ ...DEFAULTS, pair: f.pair, kurs: f.kurs }));

    const portfolio = useSelector((s: RootState) => s.ws.portfolio);
    const liveEquity = parseFloat(portfolio?.combinedEquityUsd ?? portfolio?.totalEq ?? "");
    const hasLive = Number.isFinite(liveEquity) && liveEquity > 0;
    const equity = form.syncEquity && hasLive ? liveEquity : parseInput(form.equity);
    const leverage = parseInput(form.leverage);

    const outcome: CalcOutcome = useMemo(() => calcPosition({
        side: form.side, equity, riskPct: parseInput(form.risk), leverage, entry: parseInput(form.entry),
        slMode: form.slMode, multiple: parseInput(form.multiple), slPrice: parseInput(form.slPrice),
        tpMode: form.tpMode, tpPrice: parseInput(form.tpPrice), rr: parseInput(form.rr), mmr: MMR,
    }), [form, equity, leverage]);
    const result = outcome.ok ? outcome.result : null;

    const pair = toPair(form.pair) ?? DEFAULT_PAIR;
    const instId = `${pair}-SWAP`;

    return { form, set, update, reset, equity, liveEquity, hasLive, leverage, outcome, result, pair, instId };
}

export type CalculatorModel = ReturnType<typeof useCalculator>;
