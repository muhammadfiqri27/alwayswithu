/**
 * Live pump check that runs in the browser while the dashboard is open (pure helpers, no I/O).
 *
 * Every 10 seconds the dashboard reads the price of every liquid USDT perpetual in ONE request and keeps the
 * last ~16 minutes per coin. A coin whose price is now >= the pump threshold above its LOWEST price of the last
 * 15 minutes is a pump. Same rule as the Worker's 5-minute cron, just checked every 10 seconds instead of every
 * 5 minutes. RSI-only alerts stay with the cron (RSI moves slowly).
 */

/** Same liquidity floor as the Worker screener: thinner coins are skipped. */
export const MIN_VOL_USD = 5_000_000;
export const WINDOW_MS = 15 * 60_000;
const KEEP_MS = 16 * 60_000;
/** A coin alerted live is not alerted again (live or from the cron) for this long. */
export const LIVE_COOLDOWN_MS = 60 * 60_000;

export interface LiveMarket {
    sym: string;
    last: number;
    /** 24h change, fraction. */
    chg24: number;
    volUsd: number;
}

const num = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
const PERP_RE = /^([A-Z0-9]{1,20})-USDT-SWAP$/;

/** OKX `GET /api/v5/market/tickers?instType=SWAP` body -> liquid USDT perpetuals. Throws on an OKX error code. */
export function marketsFromOkx(body: unknown): LiveMarket[] {
    const b = body as { code?: unknown; msg?: unknown; data?: unknown };
    if (!b || String(b.code) !== "0" || !Array.isArray(b.data)) {
        throw new Error(`OKX ${String(b?.code ?? "?")}: ${String(b?.msg ?? "balasan tidak dikenal").slice(0, 80)}`);
    }
    const out: LiveMarket[] = [];
    for (const r of b.data as Record<string, unknown>[]) {
        const m = PERP_RE.exec(String(r?.instId ?? ""));
        if (!m) continue;
        const last = num(r.last);
        const open = num(r.open24h);
        const volUsd = num(r.volCcy24h) * last;
        if (!(last > 0) || !(volUsd >= MIN_VOL_USD)) continue;
        out.push({ sym: m[1], last, chg24: open > 0 ? last / open - 1 : 0, volUsd });
    }
    return out;
}

/** Price samples per coin, oldest first. */
export type History = Map<string, { ts: number; px: number }[]>;

/** Add one reading of all coins and drop samples older than ~16 minutes. */
export function record(h: History, markets: LiveMarket[], now: number): void {
    for (const m of markets) {
        const list = h.get(m.sym) ?? [];
        list.push({ ts: now, px: m.last });
        while (list.length && now - list[0].ts > KEEP_MS) list.shift();
        h.set(m.sym, list);
    }
    for (const [sym, list] of h) {
        if (!list.length || now - list[list.length - 1].ts > KEEP_MS) h.delete(sym);
    }
}

/** Seed with the cron's 5-minute snapshots so a pump that started before the page opened is still seen. */
export function seed(h: History, snaps: { ts: number; px: Record<string, number> }[], now: number): void {
    for (const s of [...snaps].sort((a, b) => a.ts - b.ts)) {
        if (!(now - s.ts <= KEEP_MS && s.ts < now)) continue;
        for (const [sym, px] of Object.entries(s.px)) {
            if (!(typeof px === "number" && px > 0)) continue;
            const list = h.get(sym) ?? [];
            if (list.length && list[list.length - 1].ts >= s.ts) continue; // keep time order
            list.push({ ts: s.ts, px });
            h.set(sym, list);
        }
    }
}

/** Rise over the last 15 minutes from the lowest price seen in that window; null without an older sample. */
export function rise15(h: History, sym: string, last: number, now: number): number | null {
    let low = Infinity;
    for (const p of h.get(sym) ?? []) {
        if (p.ts < now && now - p.ts <= WINDOW_MS && p.px < low) low = p.px;
    }
    return Number.isFinite(low) ? last / low - 1 : null;
}

export interface LivePump {
    ts: number;
    sym: string;
    price: number;
    rise15: number;
    chg24: number;
}

/**
 * Coins at/above the threshold that are not cooled down, biggest rise first. Call BEFORE `record` for this
 * reading, so the current price is compared with earlier ones only.
 */
export function detectPumps(h: History, markets: LiveMarket[], now: number, pumpPct: number, cooledUntil: Record<string, number>): LivePump[] {
    const out: LivePump[] = [];
    for (const m of markets) {
        const r = rise15(h, m.sym, m.last, now);
        if (r === null || r < pumpPct / 100 || (cooledUntil[m.sym] ?? 0) > now) continue;
        out.push({ ts: now, sym: m.sym, price: m.last, rise15: r, chg24: m.chg24 });
    }
    return out.sort((a, b) => b.rise15 - a.rise15);
}

/** RSI (Wilder, like TradingView); closes oldest first. null when there are not enough. */
export function rsi(closes: number[], period = 14): number | null {
    if (closes.length < period + 1 || closes.some((c) => !(c > 0))) return null;
    let gain = 0;
    let loss = 0;
    for (let i = 1; i <= period; i++) {
        const d = closes[i] - closes[i - 1];
        if (d > 0) gain += d;
        else loss -= d;
    }
    gain /= period;
    loss /= period;
    for (let i = period + 1; i < closes.length; i++) {
        const d = closes[i] - closes[i - 1];
        gain = (gain * (period - 1) + Math.max(d, 0)) / period;
        loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    }
    if (loss === 0) return gain === 0 ? 50 : 100;
    return 100 - 100 / (1 + gain / loss);
}

/** Close of each UTC hour (OKX's 1H candles) from 15m candles, oldest first. */
export function hourCloses(bars: { ts: number; close: number }[]): number[] {
    const out: number[] = [];
    let hour = NaN;
    for (const b of bars) {
        const hh = Math.floor(b.ts / 3_600_000);
        if (hh === hour) out[out.length - 1] = b.close;
        else {
            out.push(b.close);
            hour = hh;
        }
    }
    return out;
}
