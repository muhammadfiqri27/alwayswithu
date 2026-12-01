import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { toPair } from "../../utils/pair";
import { api } from "../../services/apiClient";
import { DEFAULT_FEE, type FeeCost, type PositionTier } from "../../utils/okxFees";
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
}

const DEFAULTS: CalcForm = {
    pair: DEFAULT_PAIR, syncEquity: true, equity: "", risk: "5", leverage: "10", side: "SHORT", entry: "",
    slMode: "budget", multiple: "1", slPrice: "", tpMode: "price", tpPrice: "", rr: "2",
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

    /** Clears the numbers but keeps the pair. (The USDT/IDR rate is global now: see src/currency.) */
    const reset = () => setForm((f) => ({ ...DEFAULTS, pair: f.pair }));

    const portfolio = useSelector((s: RootState) => s.ws.portfolio);
    const liveEquity = parseFloat(portfolio?.combinedEquityUsd ?? portfolio?.totalEq ?? "");
    const hasLive = Number.isFinite(liveEquity) && liveEquity > 0;
    const equity = form.syncEquity && hasLive ? liveEquity : parseInput(form.equity);
    const leverage = parseInput(form.leverage);

    const pair = toPair(form.pair) ?? DEFAULT_PAIR;
    const instId = `${pair}-SWAP`;
    const walletIndex = useSelector((s: RootState) => s.wallet.selectedIndex);

    // The wallet's own fee rates and OKX's margin tiers for this pair. Both are optional: until they
    // arrive (or if they fail) the calculator uses OKX's regular-tier fee and the flat fallback MMR.
    const [fees, setFees] = useState<{ cost: FeeCost; source: "okx" | "default" }>({ cost: DEFAULT_FEE, source: "default" });
    const [tiers, setTiers] = useState<PositionTier[]>([]);
    useEffect(() => {
        let alive = true;
        api.getFees(instId, walletIndex).then(
            (f) => { if (alive) setFees({ cost: { maker: f.maker, taker: f.taker }, source: f.source }); },
            () => { if (alive) setFees({ cost: DEFAULT_FEE, source: "default" }); },
        );
        api.getTiers(instId).then(
            (t) => { if (alive) setTiers(t.tiers); },
            () => { if (alive) setTiers([]); },
        );
        return () => { alive = false; };
    }, [instId, walletIndex]);

    const outcome: CalcOutcome = useMemo(() => calcPosition({
        side: form.side, equity, riskPct: parseInput(form.risk), leverage, entry: parseInput(form.entry),
        slMode: form.slMode, multiple: parseInput(form.multiple), slPrice: parseInput(form.slPrice),
        tpMode: form.tpMode, tpPrice: parseInput(form.tpPrice), rr: parseInput(form.rr), mmr: MMR,
        // Entry and the stop-out are taken as market (taker); a take profit is a limit order (maker).
        fee: { entry: fees.cost.taker, sl: fees.cost.taker, tp: fees.cost.maker },
        tiers,
    }), [form, equity, leverage, fees, tiers]);
    const result = outcome.ok ? outcome.result : null;

    return { form, set, update, reset, equity, liveEquity, hasLive, leverage, outcome, result, pair, instId, fees, tiersLoaded: tiers.length > 0 };
}

export type CalculatorModel = ReturnType<typeof useCalculator>;
