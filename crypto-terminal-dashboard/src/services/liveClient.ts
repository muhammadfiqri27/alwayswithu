import { APP_CONFIG } from "../config/AppConfig";
import { apiFetch } from "./http";

/**
 * Live-update layer (connectLive / subscribe / onStatusChange / getConnectionStatus /
 * disconnectLive). There is no backend socket: topic names are kept as plain keys so
 * components subscribe the same way they always did, but the data comes from:
 *
 *  - Account topics (`/topic/w{n}/positions|orders|balance|portfolio`) are POLLED from the
 *    Worker (`GET /api/live?walletIndex=n`, one request feeds all four topics) every
 *    POLL_MS while the tab is visible. Polling pauses when the tab is hidden and backs off
 *    after errors.
 *  - The market topic (`/topic/ticker`) comes straight from OKX's PUBLIC WebSocket
 *    (no key involved).
 */

type Handler = (payload: unknown) => void;
export type ConnectionStatus = "CONNECTING" | "CONNECTED" | "DISCONNECTED" | "ERROR";

const POLL_MS = 5000;
const POLL_MAX_BACKOFF_MS = 60_000;
const OKX_PUBLIC_WS = "wss://ws.okx.com:8443/ws/v5/public";
const MARKET_INST = APP_CONFIG.defaultInstId;

const handlers = new Map<string, Set<Handler>>();
const statusListeners = new Set<(s: ConnectionStatus) => void>();
let lastStatus: ConnectionStatus = "DISCONNECTED";
let active = false;

function setStatus(s: ConnectionStatus) {
    if (s === lastStatus) return;
    lastStatus = s;
    statusListeners.forEach((cb) => cb(s));
}

export function getConnectionStatus(): ConnectionStatus {
    return lastStatus;
}

export function onStatusChange(cb: (s: ConnectionStatus) => void): () => void {
    statusListeners.add(cb);
    return () => statusListeners.delete(cb);
}

function emit(topic: string, payload: unknown) {
    handlers.get(topic)?.forEach((h) => {
        try {
            h(payload);
        } catch (e) {
            console.error(`[realtime] handler error on ${topic}`, e);
        }
    });
}

// ---- account data: polling ----------------------------------------------------

const WALLET_TOPIC = /^\/topic\/w(\d+)\/(positions|orders|balance|portfolio)$/;

function subscribedWallets(): number[] {
    const out = new Set<number>();
    for (const topic of handlers.keys()) {
        const m = WALLET_TOPIC.exec(topic);
        if (m) out.add(Number(m[1]));
    }
    return [...out];
}

interface LivePayload {
    positions: unknown[];
    orders: unknown[];
    balances: unknown[];
    portfolio: unknown;
}

let pollTimer: ReturnType<typeof setTimeout> | null = null;
let pollFails = 0;
let pollOk = false;
let pollInFlight = false;

async function pollOnce(): Promise<void> {
    if (pollInFlight) return;
    const wallets = subscribedWallets();
    if (wallets.length === 0) return;
    pollInFlight = true;
    try {
        const results = await Promise.all(wallets.map(async (w) => {
            const res = await apiFetch(`/api/live?walletIndex=${w}`);
            if (!res.ok) throw new Error(`live ${res.status}`);
            return [w, (await res.json()) as LivePayload] as const;
        }));
        for (const [w, d] of results) {
            emit(`/topic/w${w}/positions`, d.positions);
            emit(`/topic/w${w}/orders`, d.orders);
            emit(`/topic/w${w}/balance`, d.balances);
            emit(`/topic/w${w}/portfolio`, d.portfolio);
        }
        pollFails = 0;
        pollOk = true;
    } catch {
        pollFails++;
        pollOk = false;
    } finally {
        pollInFlight = false;
        refreshStatus();
    }
}

function scheduleNext() {
    if (!active) return;
    if (pollTimer) clearTimeout(pollTimer);
    const delay = Math.min(POLL_MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(pollFails, 4));
    pollTimer = setTimeout(async () => {
        pollTimer = null;
        if (typeof document === "undefined" || document.visibilityState === "visible") await pollOnce();
        scheduleNext();
    }, delay);
}

function onVisibility() {
    if (active && document.visibilityState === "visible") {
        void pollOnce();
        scheduleNext();
    }
}

// ---- market data: OKX public WebSocket ----------------------------------------

let ws: WebSocket | null = null;
let wsOpen = false;
let wsRetry: ReturnType<typeof setTimeout> | null = null;

function connectMarket() {
    if (!active || ws) return;
    if (!handlers.has("/topic/ticker")) return;
    try {
        ws = new WebSocket(OKX_PUBLIC_WS);
    } catch {
        ws = null;
        return;
    }
    const sock = ws;
    sock.onopen = () => {
        wsOpen = true;
        sock.send(JSON.stringify({ op: "subscribe", args: [{ channel: "tickers", instId: MARKET_INST }] }));
        refreshStatus();
    };
    sock.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        let msg: { arg?: { channel?: string; instId?: string }; data?: Record<string, string>[] };
        try {
            msg = JSON.parse(ev.data);
        } catch {
            return;
        }
        const ch = msg.arg?.channel;
        const data = msg.data;
        if (!Array.isArray(data) || data.length === 0) return;
        if (ch === "tickers") {
            const t = data[0];
            const last = Number(t.last);
            const open = Number(t.open24h);
            emit("/topic/ticker", {
                instId: msg.arg?.instId,
                last: t.last,
                open24h: t.open24h,
                changePercent: Number.isFinite(last) && Number.isFinite(open) && open !== 0 ? (((last - open) / open) * 100).toFixed(2) : undefined,
                high24h: t.high24h,
                low24h: t.low24h,
                volCcy24h: t.volCcy24h,
                ts: t.ts,
            });
        }
    };
    const closed = () => {
        wsOpen = false;
        ws = null;
        refreshStatus();
        if (active && !wsRetry) {
            wsRetry = setTimeout(() => {
                wsRetry = null;
                connectMarket();
            }, 3000);
        }
    };
    sock.onclose = closed;
    sock.onerror = () => sock.close();
}

function disconnectMarket() {
    if (wsRetry) {
        clearTimeout(wsRetry);
        wsRetry = null;
    }
    const s = ws;
    ws = null;
    wsOpen = false;
    s?.close();
}

// ---- status -------------------------------------------------------------------

function refreshStatus() {
    if (!active) {
        setStatus("DISCONNECTED");
        return;
    }
    const wantsAccount = subscribedWallets().length > 0;
    const wantsMarket = handlers.has("/topic/ticker");
    if (wantsAccount) {
        if (pollOk) setStatus("CONNECTED");
        else setStatus(pollFails > 0 ? "ERROR" : "CONNECTING");
    } else if (wantsMarket) {
        setStatus(wsOpen ? "CONNECTED" : "CONNECTING");
    }
}

// ---- public API (same shape as the old STOMP client) --------------------------

/** Activate the realtime layer (idempotent). */
export function connectLive(): void {
    if (active) return;
    active = true;
    setStatus("CONNECTING");
    document.addEventListener("visibilitychange", onVisibility);
    connectMarket();
    void pollOnce();
    scheduleNext();
}

/** Subscribe a handler to a topic. Returns an unsubscribe function. */
export function subscribe(topic: string, handler: Handler): () => void {
    connectLive();
    let set = handlers.get(topic);
    if (!set) {
        set = new Set();
        handlers.set(topic, set);
    }
    set.add(handler);
    if (topic === "/topic/ticker") connectMarket();
    if (WALLET_TOPIC.test(topic)) void pollOnce(); // fresh data right away (e.g. after a wallet switch)
    refreshStatus();

    return () => {
        const s = handlers.get(topic);
        if (!s) return;
        s.delete(handler);
        if (s.size === 0) handlers.delete(topic);
    };
}

/** Tear down everything (e.g. on logout). */
export function disconnectLive(): void {
    active = false;
    document.removeEventListener("visibilitychange", onVisibility);
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
    pollFails = 0;
    pollOk = false;
    disconnectMarket();
    handlers.clear();
    setStatus("DISCONNECTED");
}
