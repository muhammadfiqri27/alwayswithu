/**
 * Short-screener state shared by the Terminal card and the app-wide alert toasts.
 * Plain module store (like the currency store): one poll for the whole app, components subscribe via
 * `useScreener()`. Alerts themselves are produced by the Worker's 5-minute cron and also go to Telegram;
 * the dashboard only reads them and edits the shared settings.
 */
import { useSyncExternalStore } from "react";
import { api } from "../services/apiClient";
import type { ScreenerDto, ScreenerSettings, ScreenerSignal } from "../services/types";

const SEEN_KEY = "ctd-screener-seen";
const NOTIFY_KEY = "ctd-screener-notify";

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
}

function readNum(key: string): number {
    try {
        return Number(localStorage.getItem(key)) || 0;
    } catch {
        return 0;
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
    notify: notifyAllowed() && (() => { try { return localStorage.getItem(NOTIFY_KEY) === "1"; } catch { return false; } })(),
};
const listeners = new Set<() => void>();
const emit = (patch: Partial<ScreenerState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
};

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

/**
 * Fetch settings + feed. Signals newer than the last one this device has seen become "fresh" (toast + optional
 * browser notification). The very first load on a device only marks what is there as seen.
 */
export async function refreshScreener(): Promise<void> {
    try {
        const data = await api.getScreener();
        const seen = readNum(SEEN_KEY);
        const newest = data.feed[0]?.ts ?? 0;
        const incoming = seen > 0 ? data.feed.filter((s) => s.ts > seen) : [];
        if (newest > seen) writeStr(SEEN_KEY, String(newest));
        const fresh = incoming.length ? [...incoming, ...state.fresh].slice(0, 5) : state.fresh;
        emit({ data, error: null, fresh });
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
