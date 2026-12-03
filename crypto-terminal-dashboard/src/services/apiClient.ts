import { APP_CONFIG } from "../config/AppConfig";
import { apiFetch, errorDetail } from "./http";
import { getWalletIndex } from "./walletState";
import type {
    CandleDto,
    FundingBalanceDto,
    FundingRateDto,
    CurrencyDto,
    FeesDto,
    TiersDto,
    PairsDto,
    ScreenerDto,
    MarketTickersDto,
    ScreenerSettings,
    KursDto,
    MacroCalendarResponseDto,
    OrderDto,
    PortfolioSummaryDto,
    PositionDto,
    TickerDto,
    JournalDto,
    JournalNote,
} from "./types";

/**
 * Typed REST client for the Worker API. Every call is a read: the Worker holds a
 * read-only OKX key, so there is nothing here that places, changes or cancels an order.
 * No signing, no secrets in the browser.
 */

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    // Bearer token is attached by apiFetch (services/http.ts).
    const res = await apiFetch(path, init);
    if (!res.ok) {
        const detail = await errorDetail(res);
        throw new Error(`API ${res.status}: ${detail}`.trim());
    }
    const text = await res.text();
    try {
        return text ? (JSON.parse(text) as T) : (undefined as T);
    } catch {
        return text as unknown as T;
    }
}

// Default = the wallet selected in the switcher (evaluated on every call).
const w = (walletIndex: number = getWalletIndex()) => `walletIndex=${walletIndex}`;

export const api = {
    // positions
    getOpenPositions: (walletIndex?: number) =>
        request<PositionDto[]>(`/api/positions?${w(walletIndex)}`),
    getPositionHistory: (walletIndex?: number) =>
        request<PositionDto[]>(`/api/positions/history?${w(walletIndex)}`),
    /** Partial-close / partial-TP breakdown for one closed position (instId + its cTime..uTime window). */
    getPositionRealizedEvents: (instId: string, beginMs: number, endMs: number, walletIndex?: number) =>
        request<Record<string, any>[]>(
            `/api/positions/history/events?${w(walletIndex)}&instId=${encodeURIComponent(instId)}&begin=${beginMs}&end=${endMs}`
        ),

    // orders (pending only)
    getActiveOrders: (walletIndex?: number) =>
        request<OrderDto[]>(`/api/orders?${w(walletIndex)}`),

    // portfolio
    getPortfolioSummary: (walletIndex?: number) =>
        request<PortfolioSummaryDto>(`/api/portfolio/summary?${w(walletIndex)}`),
    /** Funding-account (wallet) balances — a separate bucket from the trading account; not counted in margin/equity. */
    getFundingBalances: (walletIndex?: number) =>
        request<FundingBalanceDto[]>(`/api/portfolio/funding-balances?${w(walletIndex)}`),

    // exchange rate (USDT → IDR), read-only, not wallet-scoped
    getKurs: () => request<KursDto>("/api/kurs"),
    /** Fee rates of the wallet's account for a perpetual (read-only, cached by the Worker). */
    getFees: (instId: string, walletIndex?: number) =>
        request<FeesDto>(`/api/fees?${w(walletIndex)}&instId=${encodeURIComponent(instId)}`),
    /** All USDT perpetuals OKX lists, busiest first (public, cached by the Worker). */
    getPairs: () => request<PairsDto>("/api/pairs"),
    /** Maintenance-margin tiers for a perpetual (public). */
    getTiers: (instId: string) => request<TiersDto>(`/api/tiers?instId=${encodeURIComponent(instId)}`),

    // display currency (IDR/USD), shared with the Telegram bot. Setting it is a display preference stored in the
    // Worker's KV; it is not an OKX write.
    getCurrency: () => request<CurrencyDto>("/api/currency"),
    // short screener (pump in 15m / RSI overbought). Settings live in the Worker's KV with the bot's /screener;
    // changing them is not an OKX write.
    getScreener: (withSnaps = false) => request<ScreenerDto>(`/api/screener${withSnaps ? "?snaps=1" : ""}`),
    /** All liquid USDT perpetuals in one call (cached 5 s on the Worker); used when OKX cannot be read directly. */
    getMarketTickers: () => request<MarketTickersDto>("/api/market/tickers"),
    setScreener: (patch: Partial<ScreenerSettings>) =>
        request<ScreenerDto>("/api/screener", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }),
    setCurrency: (currency: "idr" | "usd") =>
        request<CurrencyDto>("/api/currency", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currency }) }),

    // market
    getTicker: (instId = APP_CONFIG.defaultInstId, walletIndex?: number) =>
        request<TickerDto>(`/api/market/ticker?${w(walletIndex)}&instId=${encodeURIComponent(instId)}`),
    getFunding: (instId = APP_CONFIG.defaultInstId, walletIndex?: number) =>
        request<FundingRateDto>(`/api/market/funding?${w(walletIndex)}&instId=${encodeURIComponent(instId)}`),
    /** Recent candles, oldest first. Default 48 × 30m = last 24h. */
    getCandles: (instId = APP_CONFIG.defaultInstId, bar = "30m", limit = 48) =>
        request<CandleDto[]>(`/api/market/candles?instId=${encodeURIComponent(instId)}&bar=${encodeURIComponent(bar)}&limit=${limit}`),

    // macro (public, not wallet-scoped — HIGH-impact events only)
    getMacroCalendar: () => request<MacroCalendarResponseDto>(`/api/macro/calendar`),

    // ---- journal (Worker KV) — read-write, auth required ----
    /** Fetch all journal notes (keyed by trade posId). */
    getJournal: () => request<JournalDto>("/api/journal"),
    /** Upsert one journal note. Returns the full updated notes map. */
    setJournalNote: (note: Partial<JournalNote> & { id: string }) =>
        request<JournalDto>("/api/journal", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(note),
        }),
    /** Delete one journal note by trade id. Returns the full updated notes map. */
    deleteJournalNote: (id: string) =>
        request<JournalDto>("/api/journal", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        }),
};
