import { APP_CONFIG } from "../config/AppConfig";
import { apiFetch, errorDetail } from "./http";
import { getWalletIndex } from "./walletState";
import type {
    AlertDto,
    AlertRuleDto,
    BalanceDto,
    CandleDto,
    FundingBalanceDto,
    FundingRateDto,
    MacroCalendarResponseDto,
    OrderDto,
    PnlSnapshotDto,
    PortfolioSummaryDto,
    PositionDto,
    PriceAlertDto,
    PriceDirection,
    TickerDto,
    TradeFillDto,
    TradeJournalDto,
} from "./types";

/**
 * Typed REST client for the Worker API.
 * No signing, no secrets — the backend handles OKX auth.
 */

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    // Session cookie + CSRF header handled by apiFetch (services/http.ts).
    const res = await apiFetch(path, init);
    if (!res.ok) {
        const detail = await errorDetail(res);
        throw new Error(`API ${res.status}: ${detail}`.trim());
    }
    // Some endpoints (cancel) may return a plain string.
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

    // orders
    getActiveOrders: (walletIndex?: number) =>
        request<OrderDto[]>(`/api/orders?${w(walletIndex)}`),
    getOrderHistory: (walletIndex?: number) =>
        request<OrderDto[]>(`/api/orders/history?${w(walletIndex)}`),
    /** Cancel a pending order. instId must be the order's own instrument (OKX rejects a mismatch). */
    cancelOrder: (ordId: string, instId: string, walletIndex?: number) =>
        request<{ ok: boolean; ordId: string; instId: string }>(
            `/api/orders/${encodeURIComponent(ordId)}?${w(walletIndex)}&instId=${encodeURIComponent(instId)}`,
            { method: "DELETE" }
        ),

    // portfolio
    getPortfolioSummary: (walletIndex?: number) =>
        request<PortfolioSummaryDto>(`/api/portfolio/summary?${w(walletIndex)}`),
    getBalances: (walletIndex?: number) =>
        request<BalanceDto[]>(`/api/portfolio/balances?${w(walletIndex)}`),
    /** Funding-account (wallet) balances — separate bucket from getBalances() above; not counted in margin/equity. */
    getFundingBalances: (walletIndex?: number) =>
        request<FundingBalanceDto[]>(`/api/portfolio/funding-balances?${w(walletIndex)}`),
    /** Persisted equity/PnL history snapshots. Default lookback matches the backend default (7 days). */
    getPnlHistory: (hours = 168, walletIndex?: number) =>
        request<PnlSnapshotDto[]>(`/api/portfolio/pnl-history?${w(walletIndex)}&hours=${hours}`),
    getFills: (walletIndex?: number, limit = 100) =>
        request<TradeFillDto[]>(`/api/portfolio/fills?${w(walletIndex)}&limit=${limit}`),

    // market
    getTicker: (instId = APP_CONFIG.defaultInstId, walletIndex?: number) =>
        request<TickerDto>(`/api/market/ticker?${w(walletIndex)}&instId=${encodeURIComponent(instId)}`),
    getFunding: (instId = APP_CONFIG.defaultInstId, walletIndex?: number) =>
        request<FundingRateDto>(`/api/market/funding?${w(walletIndex)}&instId=${encodeURIComponent(instId)}`),
    /** Recent candles, oldest first. Default 48 × 30m = last 24h. */
    getCandles: (instId = APP_CONFIG.defaultInstId, bar = "30m", limit = 48) =>
        request<CandleDto[]>(`/api/market/candles?instId=${encodeURIComponent(instId)}&bar=${encodeURIComponent(bar)}&limit=${limit}`),

    // price alerts (global, not wallet-scoped)
    listPriceAlerts: (instId?: string) =>
        request<PriceAlertDto[]>(`/api/price-alerts${instId ? `?instId=${encodeURIComponent(instId)}` : ""}`),
    createPriceAlert: (body: { instId: string; direction: PriceDirection; price: number; once: boolean }) =>
        request<PriceAlertDto>(`/api/price-alerts`, { method: "POST", body: JSON.stringify(body) }),
    deletePriceAlert: (id: number) =>
        request<void>(`/api/price-alerts/${id}`, { method: "DELETE" }),

    // macro (public, not wallet-scoped — HIGH-impact events only, backend already filtered)
    getMacroCalendar: () => request<MacroCalendarResponseDto>(`/api/macro/calendar`),

    // notifications (liquidation-proximity alerts)
    getAlerts: (walletIndex?: number) =>
        request<AlertDto[]>(`/api/notifications?${w(walletIndex)}`),
    markAlertRead: (id: number) =>
        request<AlertDto>(`/api/notifications/${id}/read`, { method: "PATCH" }),
    markAllAlertsRead: (walletIndex?: number) =>
        request<{ status: string }>(`/api/notifications/read-all?${w(walletIndex)}`, { method: "POST" }),
    /** Generates + persists one mock CRITICAL alert end-to-end (for previewing the UI without a real at-risk position). */
    sendTestAlert: (walletIndex?: number) =>
        request<AlertDto>(`/api/notifications/test?${w(walletIndex)}`, { method: "POST" }),

    // alert rules (user-configurable thresholds, e.g. liquidation-progress WARNING/CRITICAL %)
    getAlertRules: (walletIndex?: number) =>
        request<AlertRuleDto[]>(`/api/alert-rules?${w(walletIndex)}`),
    createAlertRule: (body: Omit<AlertRuleDto, "id" | "subAccountId" | "createdAt">, walletIndex?: number) =>
        request<AlertRuleDto>(`/api/alert-rules?${w(walletIndex)}`, {
            method: "POST",
            body: JSON.stringify(body),
        }),
    updateAlertRule: (id: number, body: Partial<Omit<AlertRuleDto, "id" | "subAccountId" | "createdAt">>) =>
        request<AlertRuleDto>(`/api/alert-rules/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
        }),
    deleteAlertRule: (id: number) =>
        request<void>(`/api/alert-rules/${id}`, { method: "DELETE" }),

    // trade journal note/tags for a closed position (Trading History panel).
    // Stored on the position's journal_trade row, so it also shows on the Journal page.
    // cTime = OKX open time (epoch ms) — pins the lifecycle, since OKX reuses posId.
    getJournal: (posId: string, cTime?: string, walletIndex?: number) =>
        request<TradeJournalDto>(
            `/api/journal/${encodeURIComponent(posId)}?${w(walletIndex)}${cTime ? `&cTime=${encodeURIComponent(cTime)}` : ""}`
        ),
    saveJournal: (posId: string, body: { note: string; tags: string[] }, cTime?: string, walletIndex?: number) =>
        request<TradeJournalDto>(
            `/api/journal/${encodeURIComponent(posId)}?${w(walletIndex)}${cTime ? `&cTime=${encodeURIComponent(cTime)}` : ""}`,
            { method: "PUT", body: JSON.stringify(body) }
        ),
};
