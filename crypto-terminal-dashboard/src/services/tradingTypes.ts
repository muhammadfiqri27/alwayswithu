/** Types for porto-tracker `/api/trading/**`. Money values are USDT. */

export type OrderSide = "LONG" | "SHORT";
export type OrderType = "MARKET" | "LIMIT";
export type MarginMode = "CROSS" | "ISOLATED";
export type SizeUnit = "COIN" | "USDT";
export type OrderStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "UNKNOWN";

export interface TradingLimits {
    maxOrderNotionalUsd: number;
    maxLeverage: number;
    maxRiskUsd: number;
    requireStopLoss: boolean;
    allowedInstIds: string[];
}

export interface TradingStatus {
    enabled: boolean;
    halted: boolean;
    haltReason: string | null;
    simulated: boolean;
    liveAllowed: boolean;
    canTrade: boolean;
    blockedReason: string | null;
    limits: TradingLimits;
    /** New orders need a complete pre-trade checklist (APP_TRADING_REQUIRE_CHECKLIST). */
    requireChecklist: boolean;
}

export interface PlaceOrderInput {
    instId: string;
    side: OrderSide;
    orderType: OrderType;
    size: number;
    sizeUnit: SizeUnit;
    price?: number | null;
    leverage: number;
    marginMode: MarginMode;
    stopLoss?: number | null;
    takeProfit?: number | null;
    /** 8–32 alphanumerics; generated once per ticket = idempotency key. */
    clientOrderId: string;
    /** Pre-trade checklist from the Trade tab (required on place when status.requireChecklist). */
    checklist?: ChecklistSubmission | null;
}

/** Order form values without the per-ticket id and checklist (what the live preview and chart use). */
export type OrderDraft = Omit<PlaceOrderInput, "clientOrderId" | "checklist">;

// ---- pre-trade checklist (/api/trading/checklist) ---------------------------

export type ChecklistRule = "MANUAL" | "STOP_LOSS" | "MAX_RISK_PCT" | "MIN_RR" | "MAX_LEVERAGE";

export interface ChecklistItem {
    id: number;
    label: string;
    rule: ChecklistRule;
    threshold: number | null;
    /** true = decided by the server from the order (can't be ticked by hand). */
    auto: boolean;
}

/** Editor row; id null = new item. */
export interface ChecklistItemInput {
    id: number | null;
    label: string;
    rule: ChecklistRule;
    threshold: number | null;
}

export interface ChecklistSubmission {
    entryReason: string;
    setup: string | null;
    checkedItemIds: number[];
}

export interface ChecklistItemResult {
    itemId: number | null;
    label: string;
    rule: ChecklistRule;
    threshold: number | null;
    auto: boolean;
    passed: boolean;
    detail: string | null;
}

export interface ChecklistEvaluation {
    items: ChecklistItemResult[];
    reasonOk: boolean;
    complete: boolean;
    problems: string[];
    riskPct: number | null;
    equityUsd: number | null;
}

export interface OrderPlan {
    instId: string;
    side: OrderSide;
    orderType: OrderType;
    marginMode: MarginMode;
    leverage: number;
    contracts: number;
    sizeCoin: number;
    entryPrice: number;
    notionalUsd: number;
    marginUsd: number;
    stopLoss: number | null;
    takeProfit: number | null;
    riskUsd: number | null;
    rewardUsd: number | null;
    plannedRiskReward: number | null;
}

export interface PreviewResponse {
    canSubmit: boolean;
    errors: string[];
    warnings: string[];
    plan: OrderPlan | null;
    simulated: boolean;
    blockedReason: string | null;
    /** Server-evaluated checklist; null when not required and none was sent. */
    checklist: ChecklistEvaluation | null;
}

export interface OrderResult {
    clientOrderId: string;
    status: OrderStatus;
    exchangeOrderId: string | null;
    message: string | null;
    simulated: boolean;
    plan: OrderPlan | null;
}

export interface ClosePositionInput {
    instId: string;
    positionSide: OrderSide;
    marginMode: MarginMode;
    percent: number;
    clientOrderId: string;
}
