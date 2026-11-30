import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { api } from "../../services/apiClient";
import type { RootState } from "../../store";
import { toPair } from "../../utils/pair";
import { calcPosition, parseInput, type CalcOutcome, type CalcSide, type SlMode, type TpMode } from "./positionCalc";

const STORAGE_KEY = "positionCalc.v1";
/** Maintenance margin rate for the liquidation estimate (rough; OKX tiers differ per pair and size). */
export const MMR = 0.005;
export const DEFAULT_PAIR = "BTC-USDT";
/** How often the live USDT/IDR rate is refreshed while "Kurs live" is on (the Worker caches it for a minute too). */
const KURS_REFRESH_MS = 60_000;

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
    /** Follow the live USDT/IDR rate (Indodax, through the Worker); typing a rate by hand turns it off. */
    kursLive: boolean;
}

/** State of the live-rate lookup, for the small note under the rate field. */
export interface KursStatus {
    state: "off" | "loading" | "ok" | "error";
    /** Epoch ms of the last good reading. */
    at?: number;
    /** "coinbase" = backup source (an estimate): Indodax could not be reached. */
    source?: string;
    error?: string;
}

const DEFAULTS: CalcForm = {
    pair: DEFAULT_PAIR, syncEquity: true, equity: "", risk: "5", leverage: "10", side: "SHORT", entry: "",
    slMode: "budget", multiple: "1", slPrice: "", tpMode: "price", tpPrice: "", rr: "2", kurs: "16500", kursLive: true,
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

    /** Clears the numbers but keeps the pair and the exchange rate (and whether it follows the live rate). */
    const reset = () => setForm((f) => ({ ...DEFAULTS, pair: f.pair, kurs: f.kurs, kursLive: f.kursLive }));

    // Live USDT/IDR: read once when switched on, then every minute while the tab is visible. A failed
    // lookup never changes the rate: the last one stays in the field (it is saved on this device too).
    const [kursStatus, setKursStatus] = useState<KursStatus>({ state: "off" });
    const lastKursAt = useRef(0);
    const fetchKurs = useCallback(async (isCurrent: () => boolean) => {
        setKursStatus((s) => (s.state === "ok" ? s : { state: "loading", at: s.at, source: s.source }));
        try {
            const q = await api.getKurs();
            if (!isCurrent()) return;
            if (!(Number.isFinite(q.rate) && q.rate > 0)) throw new Error("kurs kosong");
            lastKursAt.current = Date.now();
            setForm((f) => (f.kursLive ? { ...f, kurs: String(Math.round(q.rate)) } : f));
            setKursStatus({ state: "ok", at: q.at, source: q.source });
        } catch (e) {
            if (!isCurrent()) return;
            setKursStatus((s) => ({ state: "error", at: s.at, source: s.source, error: e instanceof Error ? e.message.replace(/^API \d+:\s*/, "") : "gagal" }));
        }
    }, []);
    useEffect(() => {
        if (!form.kursLive) {
            setKursStatus({ state: "off" });
            return;
        }
        let current = true;
        const isCurrent = () => current;
        void fetchKurs(isCurrent);
        const timer = setInterval(() => {
            if (!document.hidden) void fetchKurs(isCurrent);
        }, KURS_REFRESH_MS);
        const onVisible = () => {
            if (!document.hidden && Date.now() - lastKursAt.current >= KURS_REFRESH_MS) void fetchKurs(isCurrent);
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            current = false;
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [form.kursLive, fetchKurs]);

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

    return { form, set, update, reset, kursStatus, equity, liveEquity, hasLive, leverage, outcome, result, pair, instId };
}

export type CalculatorModel = ReturnType<typeof useCalculator>;
