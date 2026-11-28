/** Payload shapes returned by porto-tracker. */

/**
 * Positions, orders, and balances are passed through by the backend as the
 * FULL raw OKX field set, verbatim (instId, posId, mgnMode, openAvgPx,
 * reduceOnly, eqUsd, frozenBal, imr, ...) — not a curated subset. These
 * aliases are intentionally permissive so any field OKX returns is available;
 * see backend OkxMapper.java for the source of truth on what OKX sends.
 */
export type PositionDto = Record<string, any>;
export type OrderDto = Record<string, any>;
export type BalanceDto = Record<string, any>;
/** Funding-account (wallet) balance row — a SEPARATE bucket from BalanceDto (trading account) above; not used as margin. */
export type FundingBalanceDto = Record<string, any>;

export interface PortfolioSummaryDto {
    subAccountId?: number;
    totalEq?: string;
    totalUpl?: string;
    totalRealized?: string;
    openPositions?: number;
    activeOrders?: number;
    /** Idle stablecoin (USDT/USDC) balance in the OKX Funding wallet — fetched
     * server-side in the same tick as totalEq (see backend
     * OkxSyncService#syncBalanceForWallet), not on its own independent poll,
     * so it can't disagree with totalEq about when a Funding<->Trading
     * transfer actually happened. */
    fundingEquityUsd?: string;
    /** totalEq + fundingEquityUsd, pre-combined on the backend from that same
     * paired fetch — prefer this over adding the two client-side, which used
     * to briefly double-/under-count whatever amount was just transferred
     * between the two OKX buckets. */
    combinedEquityUsd?: string;
    uTime?: string;
    /** Value held in OKX Earn (Simple Earn / staking), USDT. Shown separately —
     * NOT included in totalEq / combinedEquityUsd. */
    earnEquityUsd?: string;
}

export interface TickerDto {
    instId?: string;
    last?: string;
    open24h?: string;
    changePercent?: string;
    high24h?: string;
    low24h?: string;
    /** 24h volume in base currency (BTC for BTC-USDT-SWAP). */
    volCcy24h?: string;
    ts?: string;
}

/** One candle from GET /api/market/candles (oldest first). Prices are strings, ts is epoch ms. */
export interface CandleDto {
    ts: number;
    open: string;
    high: string;
    low: string;
    close: string;
}

export type PriceDirection = "ABOVE" | "BELOW";

/** Global price alert (GET/POST /api/price-alerts). */
export interface PriceAlertDto {
    id: number;
    instId: string;
    direction: PriceDirection;
    price: number;
    once: boolean;
    active: boolean;
    /** False while a repeating alert waits for the price to move back before it can fire again. */
    armed: boolean;
    createdAt: string;
    triggeredAt: string | null;
    triggerPrice: number | null;
}

export interface CvdDto {
    instId?: string;
    cvd: number;
    delta: number;
    ts?: string;
}

export interface FundingRateDto {
    instId?: string;
    fundingRate?: string;
    nextFundingRate?: string;
    /** Epoch ms of the next settlement — the one `fundingRate` applies to. */
    fundingTime?: string;
    nextFundingTime?: string;
    lastFee?: string;
    feeCurrency?: string;
    settledAt?: string;
}

export interface TradeFillDto {
    subAccountId?: number;
    instId?: string;
    side?: string;
    fillPx?: string;
    fillSz?: string;
    fillPnl?: string;
    fee?: string;
    feeCcy?: string;
    ts?: string;
}

/** User's own note/tags on a closed position (backend `trade_journal` table), keyed by OKX posId. */
export interface TradeJournalDto {
    posId?: string;
    note?: string;
    tags?: string[];
    updatedAt?: number;
    /** journal_trade.id the note is stored on (absent until first save). */
    journalTradeId?: number;
}

/** Liquidation-proximity alert (backend `alert` table). */
export interface AlertDto {
    id: number;
    subAccountId?: number;
    type: "LIQUIDATION_WARNING" | "LIQUIDATION_CRITICAL" | string;
    message?: string;
    status?: string;
    triggeredAt?: string;
    resolvedAt?: string | null;
    internalSymbol?: string;
    posSide?: string;
    markPrice?: number;
    liqPrice?: number;
    distancePct?: number;
    /** % of the entry->liq range already traveled when this alert fired (leverage-normalized — see backend LiquidationAlertService). */
    progressPct?: number;
    readAt?: string | null;
}

/** A point-in-time equity/PnL reading (backend `pnl_snapshot` table), persisted periodically — see OkxSyncService#maybeSnapshotPnl. */
export interface PnlSnapshotDto {
    id?: number;
    subAccountId?: number;
    realizedPnl?: number;
    unrealizedPnl?: number;
    totalEquityUsd?: number;
    snapshotAt?: string;
}

/**
 * One HIGH-impact macro-economic calendar event (CPI, PPI, NFP, FOMC, GDP,
 * etc). The backend already drops low/medium-impact events — see
 * MacroCalendarService.java — so everything this endpoint returns is worth
 * showing.
 */
export interface MacroEventDto {
    event?: string;
    country?: string;
    impact?: string;
    /** Event time as reported by the source (Finnhub), e.g. "2026-08-20 08:30:00". */
    time?: string;
    actual?: number;
    estimate?: number;
    previous?: number;
    unit?: string;
}

/**
 * `configured: false` means the backend's Finnhub API key isn't set yet — an
 * empty `events` list in that case means "not wired up", not "quiet 2 weeks".
 * See MacroController.java.
 */
export interface MacroCalendarResponseDto {
    configured: boolean;
    events: MacroEventDto[];
}

/** User-configurable alert threshold override (backend `alert_rule` table). */
export interface AlertRuleDto {
    id?: number;
    subAccountId?: number;
    alertType: string;
    thresholdValue: number;
    comparisonOperator?: string;
    isActive?: boolean;
    createdAt?: string;
}
