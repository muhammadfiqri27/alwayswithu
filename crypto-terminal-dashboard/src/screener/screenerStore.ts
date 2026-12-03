/**
 * Short-screener state shared by the Terminal card and the app-wide alert toasts.
 * Plain module store (like the currency store): components subscribe via `useScreener()`.
 *
 * Two sources of alerts:
 *  - the Worker's 5-minute cron (pump + RSI, also sent to Telegram), read from /api/screener once a minute;
 *  - a live pump check in this browser every 10 seconds while the dashboard is open and visible (see livePump.ts).
 *    Prices come straight from OKX's public REST API; if the browser cannot reach it, through the Worker
 *    (/api/market/tickers, cached 5 s). Nothing is polled while the tab is hidden.
 */
import { useSyncExternalStore } from "react";
import { api } from "../services/apiClient";
import type { ScreenerDto, ScreenerSettings, ScreenerSignal } from "../services/types";
import { detectPumps, hourCloses, LIVE_COOLDOWN_MS, marketsFromOkx, record, rsi, seed, type History, type LiveMarket } from "./livePump";

const SEEN_KEY = "ctd-screener-seen";
const NOTIFY_KEY = "ctd-screener-notify";
const COOL_KEY = "ctd-screener-live-cool";
export const LIVE_MS = 10_000;
const OKX_TICKERS = "https://www.okx.com/api/v5/market/tickers?instType=SWAP";
const LIVE_MAX = 20;

export interface LiveStatus {
    /** Where prices come from: OKX directly, or the Worker as fallback. null = not started. */
    source: "okx" | "worker" | null;
    /** Last successful reading (ms). */
    at: number | null;
    coins: number;
    error: string | null;
    /** false while the tab is hidden or the screener is off. */
    running: boolean;
}

export interface ScreenerState {
    data: ScreenerDto | null;
    /** Last fetch failed (message shown on the card); data keeps the previous answer. */
    error: string | null;
    saving: boolean;
    saveError: string | null;
    /** Signals that arrived while the app was open and are not dismissed yet (newest first). */
    fresh: ScreenerSignal[];
    /** Browser notifications wanted (and allowed) on this device. */
    notify: boolean;
    /** Pumps found by this browser's live check, newest first (this session only). */
    live: ScreenerSignal[];
    liveStatus: LiveStatus;
}

function readStr(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStr(key: string, v: string): void {
    try {
        localStorage.setItem(key, v);
    } catch {
        /* storage unavailable: only this tab remembers */
    }
}

const notifyAllowed = () => typeof Notification !== "undefined" && Notification.permission === "granted";

let state: ScreenerState = {
    data: null, error: null, saving: false, saveError: null, fresh: [],
    notify: notifyAllowed() && readStr(NOTIFY_KEY) === "1",
    live: [],
    liveStatus: { source: null, at: null, coins: 0, error: null, running: false },
};
const listeners = new Set<() => void>();
const emit = (patch: Partial<ScreenerState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
};
const emitLive = (patch: Partial<LiveStatus>) => emit({ liveStatus: { ...state.liveStatus, ...patch } });

export const subscribeScreener = (l: () => void) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
};
export const getScreenerState = () => state;
export const useScreener = () => useSyncExternalStore(subscribeScreener, getScreenerState);

const errText = (e: unknown) => (e instanceof Error ? e.message.replace(/^API \d+:\s*/, "") : "gagal");

export function signalTitle(s: ScreenerSignal): string {
    const pct = (f: number) => `${f >= 0 ? "+" : "−"}${Math.abs(f * 100).toFixed(1)}%`;
    const r = (v: number | null) => (v === null ? "–" : String(Math.round(v)));
    const move = s.kind === "pump" ? `${pct(s.rise15 ?? 0)} dalam 15m` : `RSI 15m ${r(s.rsi15)} · 1H ${r(s.rsi1h)}`;
    return `${s.kind === "pump" ? "🚀" : "🔥"} ${s.sym} ${move}`;
}

async function showSystemNotification(signals: ScreenerSignal[]): Promise<void> {
    if (!state.notify || !notifyAllowed()) return;
    const title = signals.length === 1 ? `Screener: ${signals[0].sym}` : `Screener: ${signals.length} koin`;
    const body = signals.slice(0, 4).map(signalTitle).join("\n");
    const opts: NotificationOptions = { body, tag: "ctd-screener", icon: `${import.meta.env.BASE_URL}icons/icon-192.png` };
    try {
        // Android Chrome only allows notifications through the service worker.
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) await reg.showNotification(title, opts);
        else new Notification(title, opts);
    } catch {
        /* not supported here: the in-app toast still shows */
    }
}

// ---- cooldown shared by the live check and the cron feed ------------------------------------------------------

function savedCool(): Record<string, number> {
    try {
        const v = JSON.parse(readStr(COOL_KEY) ?? "{}") as unknown;
        return v && typeof v === "object" ? (v as Record<string, number>) : {};
    } catch {
        return {};
    }
}

function liveCool(now: number): Record<string, number> {
    const saved = savedCool();
    const out: Record<string, number> = {};
    for (const [sym, until] of Object.entries(saved)) if (typeof until === "number" && until > now) out[sym] = until;
    // A pump the cron already reported counts too, so the same move is not announced twice.
    for (const s of state.data?.feed ?? []) {
        if (s.kind === "pump" && s.ts + LIVE_COOLDOWN_MS > now) out[s.sym] = Math.max(out[s.sym] ?? 0, s.ts + LIVE_COOLDOWN_MS);
    }
    return out;
}

function coolLive(syms: string[], now: number): void {
    const saved = savedCool();
    const next: Record<string, number> = {};
    for (const [sym, until] of Object.entries(saved)) if (typeof until === "number" && until > now) next[sym] = until;
    for (const s of syms) next[s] = now + LIVE_COOLDOWN_MS;
    writeStr(COOL_KEY, JSON.stringify(next));
}

/** Pumps this browser already announced live within the cooldown (server copies of them are not toasted again). */
function liveAnnounced(now: number): Set<string> {
    return new Set(Object.entries(savedCool()).filter(([, until]) => typeof until === "number" && until > now).map(([sym]) => sym));
}

// ---- cron feed + settings -------------------------------------------------------------------------------------

const history: History = new Map();
let seeded = false;

/**
 * Fetch settings + feed. Signals newer than the last one this device has seen become "fresh" (toast + optional
 * browser notification). The very first load on a device only marks what is there as seen.
 */
export async function refreshScreener(): Promise<void> {
    try {
        const data = await api.getScreener(!seeded);
        if (!seeded && data.snaps) {
            seed(history, data.snaps, Date.now());
            seeded = true;
        }
        const seen = Number(readStr(SEEN_KEY)) || 0;
        const newest = data.feed[0]?.ts ?? 0;
        const announced = liveAnnounced(Date.now());
        const incoming = seen > 0 ? data.feed.filter((s) => s.ts > seen && !(s.kind === "pump" && announced.has(s.sym))) : [];
        if (newest > seen) writeStr(SEEN_KEY, String(newest));
        const fresh = incoming.length ? [...incoming, ...state.fresh].slice(0, 5) : state.fresh;
        emit({ data: { ...data, snaps: undefined }, error: null, fresh });
        if (incoming.length) void showSystemNotification(incoming);
    } catch (e) {
        emit({ error: errText(e) });
    }
}

export async function saveScreener(patch: Partial<ScreenerSettings>): Promise<void> {
    emit({ saving: true, saveError: null });
    try {
        emit({ data: await api.setScreener(patch), saving: false });
    } catch (e) {
        emit({ saving: false, saveError: errText(e) });
    }
}

export const dismissFresh = (ts?: number, sym?: string) =>
    emit({ fresh: ts === undefined ? [] : state.fresh.filter((s) => !(s.ts === ts && s.sym === sym)) });

/** Ask for notification permission (must run from a click). */
export async function toggleNotify(): Promise<void> {
    if (state.notify) {
        writeStr(NOTIFY_KEY, "0");
        emit({ notify: false });
        return;
    }
    if (typeof Notification === "undefined") return;
    const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    const on = p === "granted";
    writeStr(NOTIFY_KEY, on ? "1" : "0");
    emit({ notify: on });
}

export const notifySupported = () => typeof Notification !== "undefined";
export const notifyBlocked = () => typeof Notification !== "undefined" && Notification.permission === "denied";

// ---- live pump check (every 10 s while visible) -----------------------------------------------------------------

let source: "okx" | "worker" = "okx";
let timer: number | null = null;
let busy = false;

/** One reading of all liquid USDT perpetuals: OKX directly; if the browser cannot reach it, via the Worker. */
async function readMarkets(): Promise<LiveMarket[]> {
    if (source === "okx") {
        // null = blocked (CORS / network filter): use the Worker for the rest of this session
        const res = await fetch(OKX_TICKERS, { cache: "no-store", credentials: "omit" }).catch(() => null);
        if (res) {
            if (!res.ok && res.status !== 429) throw new Error(`OKX HTTP ${res.status}`);
            return marketsFromOkx(await res.json()); // an OKX error code (e.g. 50011) just skips this reading
        }
        source = "worker";
    }
    return (await api.getMarketTickers()).markets;
}

/** RSI 15m and 1H for a live pump (one Worker request); the signal is updated in place when it arrives. */
async function addRsi(sym: string, ts: number): Promise<void> {
    try {
        const candles = await api.getCandles(`${sym}-USDT-SWAP`, "15m", 300);
        const bars = candles.map((c) => ({ ts: Number(c.ts), close: Number(c.close) })).filter((b) => b.close > 0).sort((a, b) => a.ts - b.ts);
        const r15 = rsi(bars.map((b) => b.close));
        const r1h = rsi(hourCloses(bars));
        const upd = (s: ScreenerSignal) => (s.live && s.sym === sym && s.ts === ts ? { ...s, rsi15: r15, rsi1h: r1h } : s);
        emit({ live: state.live.map(upd), fresh: state.fresh.map(upd) });
    } catch {
        /* RSI stays "–"; the pump alert itself already went out */
    }
}

async function tick(): Promise<void> {
    const settings = state.data?.settings;
    const visible = typeof document === "undefined" || document.visibilityState === "visible";
    if (!settings?.on || !visible || busy) {
        if (state.liveStatus.running) emitLive({ running: false });
        return;
    }
    busy = true;
    try {
        const markets = await readMarkets();
        const now = Date.now();
        const pumps = detectPumps(history, markets, now, settings.pump, liveCool(now)).slice(0, 5);
        record(history, markets, now);
        emitLive({ source, at: now, coins: markets.length, error: null, running: true });
        if (pumps.length) {
            const signals: ScreenerSignal[] = pumps.map((p) => ({
                ts: p.ts, sym: p.sym, kind: "pump", price: p.price, rise15: p.rise15, chg1h: null, chg24: p.chg24, rsi15: null, rsi1h: null, live: true,
            }));
            coolLive(pumps.map((p) => p.sym), now);
            emit({ live: [...signals, ...state.live].slice(0, LIVE_MAX), fresh: [...signals, ...state.fresh].slice(0, 5) });
            void showSystemNotification(signals);
            for (const s of signals) void addRsi(s.sym, s.ts);
        }
    } catch (e) {
        emitLive({ source, error: errText(e), running: true });
    } finally {
        busy = false;
    }
}

/** Start the 10-second live check (idempotent). It does nothing while the tab is hidden or the screener is off. */
export function startLive(): () => void {
    if (timer === null) {
        timer = window.setInterval(() => void tick(), LIVE_MS);
        void tick();
    }
    return () => {
        if (timer !== null) window.clearInterval(timer);
        timer = null;
        emitLive({ running: false });
    };
}

export const liveTickNow = () => tick();
