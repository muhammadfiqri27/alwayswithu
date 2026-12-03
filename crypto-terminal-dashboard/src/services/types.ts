/** Payload shapes returned by the Worker API (a thin pass-through of OKX responses). */

/**
 * Positions, orders, and balances are passed through by the Worker as the
 * raw OKX field set (instId, posId, mgnMode, openAvgPx, reduceOnly, eqUsd,
 * frozenBal, imr, ...) — not a curated subset. These aliases are intentionally
 * permissive so any field OKX returns is available; the OKX REST docs are the
 * source of truth for what each field means.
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
     * by the Worker in the same request as totalEq, so the two can't disagree
     * about when a Funding<->Trading transfer actually happened. */
    fundingEquityUsd?: string;
    /** totalEq + fundingEquityUsd, pre-combined by the Worker from that same
     * paired fetch — prefer this over adding the two client-side, which used
     * to briefly double-/under-count whatever amount was just transferred
     * between the two OKX buckets. */
    combinedEquityUsd?: string;
    uTime?: string;
    /** Value held in OKX Earn (Simple Earn / staking), USDT. Shown separately —
     * NOT included in totalEq / combinedEquityUsd. */
    earnEquityUsd?: string;
}

/** GET /api/kurs: live USDT/IDR. `source` is "indodax" (last trade) or "coinbase" (backup estimate when
 * Indodax is unreachable). `at` is epoch ms of the reading. */
export interface KursDto {
    rate: number;
    pair: string;
    source: string;
    at: number;
}

export interface CurrencyDto {
    currency: "idr" | "usd";
    /** false = the Worker has no owner configured, so the choice only lives in this browser. */
    synced: boolean;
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
/** GET /api/fees: this wallet's maker/taker cost for a USDT perpetual. source "default" = regular-tier fallback. */
export interface FeesDto {
    instId: string;
    maker: number;
    taker: number;
    source: "okx" | "default";
    error?: string;
}

/** One screener alert (same object the Telegram message was built from). Fractions, not percent. */
export interface ScreenerSignal {
    ts: number;
    sym: string;
    kind: "pump" | "rsi";
    price: number;
    rise15: number | null;
    chg1h: number | null;
    chg24: number;
    rsi15: number | null;
    rsi1h: number | null;
    /** Found by the dashboard's own 10-second check (not by the Worker cron); only lives in this browser. */
    live?: boolean;
}

export interface ScreenerSettings {
    on: boolean;
    /** RSI(14) 15m or 1H at/above this counts as overbought. */
    rsi: number;
    /** Percent rise within 15 minutes that counts as a pump. */
    pump: number;
}

/** GET/PUT /api/screener: settings shared with the bot's /screener, plus the latest alerts (newest first). */
export interface ScreenerDto {
    settings: ScreenerSettings;
    synced: boolean;
    at: number | null;
    feed: ScreenerSignal[];
    limits: { rsiMin: number; rsiMax: number; pumpMin: number; pumpMax: number };
    /** Only with ?snaps=1: the cron's price snapshots of the last 16 minutes (seed for the live check). */
    snaps?: { ts: number; px: Record<string, number> }[];
}

// ---- Trading Journal (Worker KV) -----------------------------------------------

/** One annotated trade entry. `id` is the OKX posId (ClosedTrade.key). */
export interface JournalNote {
    id: string;
    sl?: number;        // planned Stop-Loss price
    tp?: number;        // planned Take-Profit price
    size?: number;      // position size USDT
    notes: string;      // free text
    updatedAt: number;  // epoch ms
}

export type JournalData = Record<string, JournalNote>;
/** GET/PUT/DELETE /api/journal */
export interface JournalDto { notes: JournalData; }

// ---- Market data ----------------------------------------------------------------

/** GET /api/market/tickers: liquid USDT perpetuals (fallback source for the live pump check). */
export interface MarketTickersDto {
    markets: { sym: string; last: number; chg24: number; volUsd: number }[];
    at: number;
}

/** GET /api/pairs: every USDT-margined perpetual OKX lists ("BTC-USDT"), busiest first (public). */
export interface PairsDto {
    pairs: string[];
    source: "okx";
}

/** GET /api/tiers: OKX maintenance-margin tiers for a pair (public). */
export interface TiersDto {
    instId: string;
    tiers: { minSz: number; maxSz: number; mmr: number; maxLever: number }[];
    source: "okx" | "none";
}

export interface CandleDto {
    ts: number;
    open: string;
    high: string;
    low: string;
    close: string;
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

/**
 * One HIGH-impact macro-economic calendar event (CPI, PPI, NFP, FOMC, GDP,
 * etc). The Worker already drops low/medium-impact events (same calendar the
 * Telegram bot uses), so everything this endpoint returns is worth showing.
 */
export interface MacroEventDto {
    event?: string;
    country?: string;
    impact?: string;
    /** Event time as reported by the calendar source, e.g. "2026-08-20 08:30:00". */
    time?: string;
    actual?: number;
    estimate?: number;
    previous?: number;
    unit?: string;
}

/**
 * `configured: false` means the calendar source isn't set up — an empty
 * `events` list in that case means "not wired up", not "quiet 2 weeks".
 */
export interface MacroCalendarResponseDto {
    configured: boolean;
    events: MacroEventDto[];
}
