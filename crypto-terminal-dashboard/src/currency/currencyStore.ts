/**
 * Global display currency (IDR or USD) and the USDT/IDR rate behind it.
 *
 * A plain module store instead of React context so non-component helpers (mappers, share-card data)
 * can format with the current choice, while components subscribe through `useCurrency()`.
 *
 * - The choice is kept in localStorage and synced to the Worker (`/api/currency`, stored with the bot's
 *   settings), so the Telegram bot and the dashboard always use the same currency.
 * - The rate is the live Indodax USDT/IDR (via the Worker), or a manual number typed in the calculator.
 *   The last good rate is remembered so IDR keeps working if the live fetch fails.
 */
import type { Currency, MoneyCtx } from "./format";

const CURRENCY_KEY = "ctd-currency";
const KURS_KEY = "ctd-kurs.v1";
export const DEFAULT_MANUAL_KURS = 16500;

export type KursState = "off" | "loading" | "ok" | "error";
export type SyncState = "idle" | "synced" | "local" | "error";

export interface CurrencySnapshot {
    currency: Currency;
    /** true = follow the live Indodax rate; false = use `manual`. */
    kursLive: boolean;
    manual: number;
    /** Last live rate (kept across reloads); null until one was ever fetched. */
    liveRate: number | null;
    kursAt?: number;
    kursSource?: string;
    kursState: KursState;
    kursError?: string;
    sync: SyncState;
    /** Effective rate used for conversion, or null if none. */
    kurs: number | null;
    money: MoneyCtx;
}

interface StoredKurs {
    live: boolean;
    manual: number;
    rate?: number;
    at?: number;
    source?: string;
}

function read(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function write(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* private mode / storage full: the choice just lasts for this tab */
    }
}

const validRate = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 1000 && n <= 100000;

function loadKurs(): StoredKurs {
    try {
        const raw = JSON.parse(read(KURS_KEY) ?? "null") as Partial<StoredKurs> | null;
        if (raw && typeof raw === "object") {
            return {
                live: raw.live !== false,
                manual: validRate(raw.manual) ? raw.manual : DEFAULT_MANUAL_KURS,
                ...(validRate(raw.rate) ? { rate: raw.rate, at: typeof raw.at === "number" ? raw.at : undefined, source: typeof raw.source === "string" ? raw.source : undefined } : {}),
            };
        }
    } catch {
        /* fall through to defaults */
    }
    return { live: true, manual: DEFAULT_MANUAL_KURS };
}

function build(p: Omit<CurrencySnapshot, "kurs" | "money">): CurrencySnapshot {
    const kurs = p.kursLive ? p.liveRate : p.manual;
    return { ...p, kurs, money: { currency: p.currency, kurs } };
}

const storedKurs = loadKurs();
const storedCurrency = read(CURRENCY_KEY);

let state: CurrencySnapshot = build({
    currency: storedCurrency === "usd" ? "usd" : "idr",
    kursLive: storedKurs.live,
    manual: storedKurs.manual,
    liveRate: storedKurs.rate ?? null,
    kursAt: storedKurs.at,
    kursSource: storedKurs.source,
    kursState: storedKurs.live ? "loading" : "off",
    sync: "idle",
});

const listeners = new Set<() => void>();

function set(patch: Partial<Omit<CurrencySnapshot, "kurs" | "money">>): void {
    // kurs/money are derived by build(); everything else carries over.
    state = build({ ...state, ...patch });
    for (const l of listeners) l();
}

function persistKurs(): void {
    const s: StoredKurs = { live: state.kursLive, manual: state.manual, ...(state.liveRate !== null ? { rate: state.liveRate, at: state.kursAt, source: state.kursSource } : {}) };
    write(KURS_KEY, JSON.stringify(s));
}

export const getCurrencyState = (): CurrencySnapshot => state;

export function subscribeCurrency(fn: () => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}

/** Current money context for plain (non-React) formatters. */
export const getMoney = (): MoneyCtx => state.money;

/** Change the currency locally (instant). The caller is responsible for syncing it to the server. */
export function setCurrencyLocal(currency: Currency): void {
    if (currency === state.currency) return;
    write(CURRENCY_KEY, currency);
    set({ currency });
}

export function setSync(sync: SyncState): void {
    if (sync !== state.sync) set({ sync });
}

/** Adopt the server's choice (it is shared with the bot). */
export function adoptServerCurrency(currency: Currency): void {
    write(CURRENCY_KEY, currency);
    set({ currency, sync: "synced" });
}

export function setKursLive(live: boolean): void {
    set({ kursLive: live, kursState: live ? "loading" : "off", kursError: undefined });
    persistKurs();
}

/** Typing a rate turns "live" off (same behaviour the calculator always had). Invalid input is ignored. */
export function setKursManual(rate: number): void {
    if (!validRate(rate)) return;
    set({ manual: rate, kursLive: false, kursState: "off", kursError: undefined });
    persistKurs();
}

export function kursLoading(): void {
    if (state.kursLive && state.kursState !== "ok") set({ kursState: "loading" });
}

export function kursLoaded(rate: number, at: number, source: string): void {
    if (!validRate(rate)) return kursFailed("kurs tidak masuk akal");
    set({ liveRate: Math.round(rate), kursAt: at, kursSource: source, kursState: state.kursLive ? "ok" : "off", kursError: undefined });
    persistKurs();
}

export function kursFailed(error: string): void {
    set({ kursState: state.kursLive ? "error" : "off", kursError: error });
}
