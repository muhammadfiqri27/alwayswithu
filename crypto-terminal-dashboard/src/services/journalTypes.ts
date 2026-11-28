/**
 * Types for the trade-journal API (porto-tracker `/api/trade-journal/**`).
 * BigDecimal fields arrive as JSON numbers; timestamps as ISO-8601 strings.
 */

export type TradeSide = "LONG" | "SHORT";
export type TradeStatus = "OPEN" | "CLOSED";
export type TradeSource = "MANUAL" | "OKX";
export type TradeOutcome = "WIN" | "LOSS" | "BREAKEVEN" | "OPEN";

export interface JournalTrade {
    id: number;
    source: TradeSource;
    externalId: string | null;
    exchange: string | null;
    symbol: string;
    side: TradeSide;
    status: TradeStatus;
    entryPrice: number;
    exitPrice: number | null;
    size: number;
    notional: number | null;
    leverage: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    fees: number;
    grossPnl: number | null;
    realizedPnl: number | null;
    riskAmount: number | null;
    rMultiple: number | null;
    plannedRiskReward: number | null;
    returnPct: number | null;
    roePct: number | null;
    holdingMinutes: number | null;
    outcome: TradeOutcome;
    setup: string | null;
    timeframe: string | null;
    emotion: string | null;
    rating: number | null;
    notes: string | null;
    tags: string[];
    openedAt: string;
    closedAt: string | null;
    createdAt: string;
    updatedAt: string;
    /** Ignored by the user ("abaikan"): listed, but not counted in any statistic. */
    excluded: boolean;
    /** Pre-trade checklist (Trade tab) this position was opened with; null = traded without it. */
    checklist: ChecklistSnapshot | null;
}

/** One evaluated checklist item as stored with the trade. */
export interface ChecklistSnapshotItem {
    label: string;
    rule: string;
    threshold: number | null;
    passed: boolean;
    detail: string | null;
}

/** journal_trade.checklist — copied from the order's trade plan when the position is imported. */
export interface ChecklistSnapshot {
    planId: number;
    placedAt: string | null;
    orderType: string;
    leverage: number;
    entryReason: string;
    setup: string | null;
    entryPrice: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    riskUsd: number | null;
    riskPct: number | null;
    plannedRr: number | null;
    items: ChecklistSnapshotItem[];
}

/** Result of POST /okx/exclude. */
export interface TradeExclusionResult {
    requested: number;
    changed: number;
    /** Ids not found in OKX history (nothing to ignore). */
    notFound: number;
    /** The wallet's full ignore list after the change. */
    excludedIds: string[];
}

/** Create/update payload — status & PnL are derived server-side. */
export interface JournalTradeInput {
    symbol: string;
    exchange?: string | null;
    side: TradeSide;
    entryPrice: number;
    exitPrice?: number | null;
    size: number;
    leverage?: number | null;
    stopLoss?: number | null;
    takeProfit?: number | null;
    fees?: number | null;
    /** Optional override of computed net PnL. */
    realizedPnl?: number | null;
    setup?: string | null;
    timeframe?: string | null;
    emotion?: string | null;
    rating?: number | null;
    notes?: string | null;
    tags?: string[];
    openedAt: string;
    closedAt?: string | null;
}

export interface JournalFilters {
    from?: string;
    to?: string;
    symbol?: string;
    side?: TradeSide;
    status?: TradeStatus;
    setup?: string;
    tag?: string;
}

export interface JournalSummary {
    totalTrades: number;
    openTrades: number;
    wins: number;
    losses: number;
    breakeven: number;
    winRate: number;
    netPnl: number;
    grossProfit: number;
    grossLoss: number;
    totalFees: number;
    totalVolume: number;
    profitFactor: number | null;
    avgWin: number | null;
    avgLoss: number | null;
    payoffRatio: number | null;
    expectancy: number;
    largestWin: number | null;
    largestLoss: number | null;
    maxConsecutiveWins: number;
    maxConsecutiveLosses: number;
    currentStreak: number;
    maxDrawdown: number;
    avgRMultiple: number | null;
    tradesWithStopLoss: number;
    avgHoldingMinutes: number | null;
}

export interface EquityPoint {
    time: number;
    tradeId: number | null;
    symbol: string;
    pnl: number;
    cumulative: number;
    drawdown: number;
}

export interface DailyPnl {
    date: string;
    pnl: number;
    trades: number;
    wins: number;
}

export interface StatsBucket {
    key: string;
    trades: number;
    wins: number;
    losses: number;
    winRate: number;
    netPnl: number;
    avgPnl: number;
}

export interface JournalStats {
    summary: JournalSummary;
    equityCurve: EquityPoint[];
    daily: DailyPnl[];
    bySymbol: StatsBucket[];
    bySetup: StatsBucket[];
    bySide: StatsBucket[];
    byTag: StatsBucket[];
    byEmotion: StatsBucket[];
    byDayOfWeek: StatsBucket[];
    byHour: StatsBucket[];
    /** Keys WITH_CHECKLIST / NO_CHECKLIST. */
    byChecklist: StatsBucket[];
}

export interface JournalMeta {
    symbols: string[];
    setups: string[];
    tags: string[];
    emotions: string[];
    timeframes: string[];
    /** Notes still in the legacy trade_journal table; merged on the next OKX import. */
    legacyNotesPending: number;
}

export interface ImportResult {
    fetched: number;
    imported: number;
    alreadyImported: number;
    skipped: number;
    legacyNotesMerged: number;
}

/** A closed OKX position offered by the "Ambil dari riwayat OKX" picker. */
export interface OkxPositionCandidate {
    /** "<posId>:<cTime>" — the journal's key for OKX rows. */
    externalId: string;
    posId: string;
    symbol: string;
    side: TradeSide;
    entryPrice: number;
    exitPrice: number;
    size: number;
    leverage: number | null;
    fees: number;
    realizedPnl: number;
    openedAt: string;
    closedAt: string;
    tags: string[];
    /** Already a journal row (imported or linked). */
    inJournal: boolean;
}

/** Journal one OKX position: numbers come from OKX server-side, only the review is sent. */
export interface OkxJournalInput {
    externalId: string;
    stopLoss?: number | null;
    takeProfit?: number | null;
    setup?: string | null;
    timeframe?: string | null;
    emotion?: string | null;
    rating?: number | null;
    notes?: string | null;
    tags?: string[];
}

/** One wallet in the combined ("Statistik gabungan") view. */
export interface OverallWalletStats {
    index: number;
    label: string;
    simulated: boolean;
    /** Counted in the combined numbers. */
    included: boolean;
    /** Null for demo wallets and wallets missing in the database. */
    summary: JournalSummary | null;
    /** Why the wallet has no numbers, else null. */
    note: string | null;
}

/** Trade-quality Venn: profit × stop loss × setup. Region counts are exclusive. */
export interface OverallVenn {
    total: number;
    win: number;
    withStopLoss: number;
    withSetup: number;
    onlyWin: number;
    onlyStopLoss: number;
    onlySetup: number;
    winAndStopLoss: number;
    winAndSetup: number;
    stopLossAndSetup: number;
    all: number;
    none: number;
    stopLossAndSetupTrades: number;
    winRateWithStopLossAndSetup: number | null;
    noStopLossTrades: number;
    winRateWithoutStopLoss: number | null;
}

export interface OverallStats {
    wallets: OverallWalletStats[];
    summary: JournalSummary;
    equityCurve: EquityPoint[];
    bySymbol: StatsBucket[];
    bySide: StatsBucket[];
    venn: OverallVenn;
}

export interface OverallTrade {
    walletIndex: number;
    walletLabel: string;
    trade: JournalTrade;
}

export interface OverallFilters {
    from?: string;
    /** Wallet indexes to count; undefined = every non-demo wallet. */
    wallets?: number[];
}

// ---- Rencana vs Aktual (/plan-vs-actual) ------------------------------------

/** How a trade's actual exit relates to its planned SL/TP (see PlanReplay in porto-tracker). */
export type PlanLabel =
    | "ON_PLAN"
    | "EARLY_EXIT"
    | "MISSED_TP"
    | "WIDE_LOSS"
    | "LUCKY_HOLD"
    | "PAST_TP"
    | "EARLY_CUT"
    | "MANUAL_EXIT";

export interface PlanSummary {
    trades: number;
    wins: number;
    /** 0..100; null when there are no trades. */
    winRate: number | null;
    avgWinR: number | null;
    avgLossR: number | null;
    /** avgWinR / avgLossR. */
    rewardRisk: number | null;
    profitFactor: number | null;
    totalR: number;
    totalUsd: number;
}

export interface PlanCategory {
    label: PlanLabel;
    count: number;
    /** plan - actual: positive = following the plan would have earned more. */
    leakR: number;
    leakUsd: number;
}

export interface PlanTradeRow {
    id: number;
    symbol: string;
    side: TradeSide;
    openedAt: string;
    closedAt: string;
    entryPrice: number;
    exitPrice: number;
    stopLoss: number;
    takeProfit: number;
    firstHit: "TP" | "SL" | null;
    hitPhase: "DURING" | "AFTER" | null;
    hitAt: string | null;
    /** SL and TP inside the same candle; counted as SL. */
    ambiguous: boolean;
    bar: string;
    plannedRr: number;
    planR: number;
    actualR: number;
    diffR: number;
    riskUsd: number | null;
    label: PlanLabel;
}

export interface PlanVsActual {
    actual: PlanSummary;
    plan: PlanSummary;
    leakR: number;
    leakUsd: number;
    categories: PlanCategory[];
    trades: PlanTradeRow[];
    skipped: { noPlan: number; invalidLevels: number; noData: number };
    /** Trades whose price data is still loading; ask again. */
    pending: number;
}
