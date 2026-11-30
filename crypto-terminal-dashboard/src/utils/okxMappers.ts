import { liqDistancePctOf, liqProgressPctOf } from "./riskTiers";

/**
 * Shared mappers from raw OKX REST/WS field objects (orders, positions) into
 * the shape the dashboard components render. Both ActiveOrders and
 * OpenPosition used to hand-roll their own near-identical, `any`-typed
 * version of this — centralized here so there's one place to fix a mapping
 * bug or add a field.
 *
 * OKX always returns numeric fields as strings; OkxRawFields only lists the
 * subset actually read below, not the full OKX schema.
 */
export interface OkxRawFields {
    ordId?: string;
    posId?: string;
    instId?: string;
    reduceOnly?: string;
    posSide?: string;
    side?: string;
    px?: string;
    triggerPx?: string;
    tpTriggerPx?: string;
    slTriggerPx?: string;
    sz?: string;
    tdMode?: string;
    posMode?: string;
    /** Position margin mode: "cross" | "isolated". */
    mgnMode?: string;
    lever?: string;
    upl?: string;
    uplRatio?: string;
    avgPx?: string;
    markPx?: string;
    margin?: string;
    notionalUsd?: string;
    liqPx?: string;
    pos?: string;
}

export type OrderType = "limit_long" | "limit_short" | "take_profit" | "stop_loss";

export interface Order {
    id: string | number;
    /** Raw OKX instrument (e.g. "SOL-USDT-SWAP") — needed to cancel the order. */
    instId: string;
    pair: string;
    type: OrderType;
    triggerPrice: string;
    size: string;
    leverage?: string | null;
    marginMode: string; // "ISOLATED" or "CROSS"
    positionSide: "LONG" | "SHORT";
    tpAmountUsdt?: string | null;
    /** Same amount as a number (USDT), so it can be shown in the display currency. */
    tpAmountUsdtValue?: number | null;
}

export interface Position {
    id: string;
    coin: string;
    pair: string;
    side: "LONG" | "SHORT";
    type: "Isolated" | "Cross";
    leverage: string;
    pnl: string;
    pnlPct: number;
    entryPrice: string;
    markPrice: string;
    margin: string;
    size: string;
    liqPrice: string;
    /** % of the way from entry price to liquidation price the mark has traveled (0 = at entry, 100 = at liq). Clamped to [0, 100]. */
    liqProgressPct: number;
    /** Pure price-distance-to-liquidation, |mark - liq| / mark * 100 — same definition used by AccountRiskSummary/riskTiers. */
    liqDistancePct: number;
    /** ROE-based bar width, e.g. "42%" (legacy visual). */
    barWidth?: string;
    /** Money fields as numbers (USDT), so they can be shown in the display currency. */
    pnlUsd: number;
    marginUsd: number;
    notionalUsd: number;
}

export function mapOkxOrder(raw: OkxRawFields): Order {
    if (!raw || !raw.ordId) {
        return {
            id: Math.random().toString(),
            instId: "",
            pair: "Loading...",
            type: "limit_long",
            triggerPrice: "$0.00",
            size: "0.00",
            marginMode: "ISOLATED",
            positionSide: "LONG",
        };
    }

    // Position side isn't always given directly on a reduce-only (closing)
    // order — it's the opposite of the order's own side in that case.
    const isReduceOnly = raw.reduceOnly === "true";
    let isLong = raw.posSide === "long" || raw.side === "buy";
    if (isReduceOnly) {
        isLong = raw.side === "sell";
    }

    let orderType: OrderType = isLong ? "limit_long" : "limit_short";
    if (isReduceOnly) {
        orderType = "take_profit";
    }

    const price = raw.px || raw.triggerPx || raw.tpTriggerPx || raw.slTriggerPx || "0.00";
    const numericPrice = parseFloat(price);

    const formattedPrice = !isNaN(numericPrice)
        ? "$" + numericPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : "$" + price;

    const symbol = raw.instId ? raw.instId.split("-")[0] : "BTC";
    const sizeStr = (raw.sz || "0") + " " + symbol;

    // Notional (USDT) value = price * contract size * per-instrument contract
    // multiplier. OKX doesn't return the multiplier on the order payload
    // itself, so a small per-symbol lookup is used here as an approximation.
    let tpAmountUsdtStr: string | null = null;
    let tpAmountUsdtValue: number | null = null;
    if (!isNaN(numericPrice)) {
        const orderSz = parseFloat(raw.sz || "0");
        let contractMultiplier = 1;
        if (raw.instId) {
            if (raw.instId.startsWith("BTC-")) {
                contractMultiplier = 0.01;
            } else if (raw.instId.startsWith("HYPE-") || raw.instId.startsWith("ETH-")) {
                contractMultiplier = 0.1;
            } else if (raw.instId.startsWith("SHIB-") || raw.instId.startsWith("PEPE-")) {
                contractMultiplier = 1000000;
            }
        }
        const totalUsdtValue = numericPrice * orderSz * contractMultiplier;
        tpAmountUsdtValue = Number.isFinite(totalUsdtValue) ? totalUsdtValue : null;
        tpAmountUsdtStr = "$" + totalUsdtValue.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    }

    return {
        id: raw.ordId,
        instId: raw.instId ?? "",
        pair: raw.instId ? raw.instId.replace("-SWAP", "").replace("-", " / ") : "UNKNOWN",
        type: orderType,
        triggerPrice: formattedPrice,
        size: sizeStr,
        // OKX's orders-pending payload does include `lever` (verbatim
        // passthrough from OkxMapper.parseOrders) — previously this was a
        // hardcoded "7x" placeholder that never matched the real order.
        // Falls back to null (hide the pill) rather than guessing a number
        // when `lever` is genuinely absent, so a wrong value is never shown.
        leverage: raw.lever ? `${raw.lever}x` : null,
        marginMode: raw.tdMode ? raw.tdMode.toUpperCase() : "ISOLATED",
        positionSide: isLong ? "LONG" : "SHORT",
        tpAmountUsdt: tpAmountUsdtStr,
        tpAmountUsdtValue,
    };
}

export function mapOkxPosition(data: OkxRawFields): Position {
    // Hedge mode reports shorts as posSide "short" with a POSITIVE pos, so only
    // fall back to the sign of pos in net mode.
    const isLong = data.posSide === "long" || (data.posSide !== "short" && parseFloat(data.pos || "0") > 0);
    const pnl = parseFloat(data.upl || "0");
    const roe = parseFloat(data.uplRatio || "0") * 100;

    const formatPnl = (val: number) => {
        const absVal = Math.abs(val).toFixed(2);
        return val < 0 ? `-$${absVal}` : `$${absVal}`;
    };
    const formatCurrency = (val?: string) =>
        "$" + parseFloat(val || "0").toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // Liquidation-proximity bar: 0% = at entry price, 100% = at liq price.
    // Previously this bar's fill width was driven by ROE% (unrelated to the
    // actual liq price), which is why it could show a big red bar on a
    // position that was nowhere near liquidation. This is the real distance
    // traveled from entry toward liq, clamped so a position that's moved
    // favorably (away from liq) just shows an empty bar instead of negative
    // width. Formula lives in riskTiers.ts (single source of truth, shared
    // with AccountRiskSummary).
    const entryPx = parseFloat(data.avgPx || "0");
    const markPx = parseFloat(data.markPx || "0");
    const liqPx = parseFloat(data.liqPx || "0");
    const liqProgressPct = liqProgressPctOf(entryPx, markPx, liqPx, isLong);
    const liqDistancePct = liqDistancePctOf(markPx, liqPx);

    return {
        id: data.posId || "",
        coin: data.instId ? data.instId.split("-")[0] : "",
        pair: data.instId ? data.instId.replace("-SWAP", "") : "",
        side: isLong ? "LONG" : "SHORT",
        type: data.mgnMode === "isolated" ? "Isolated" : "Cross", // OKX field is mgnMode (posMode is account-level)
        leverage: (data.lever || "0") + "x",
        pnl: formatPnl(pnl),
        pnlPct: roe,
        entryPrice: formatCurrency(data.avgPx),
        markPrice: formatCurrency(data.markPx),
        margin: "$" + parseFloat(data.margin || "0").toFixed(2),
        size: parseFloat(data.notionalUsd || "0").toFixed(2),
        liqPrice: formatCurrency(data.liqPx),
        liqProgressPct,
        liqDistancePct,
        barWidth: Math.min(Math.abs(roe), 100) + "%",
        pnlUsd: Number.isFinite(pnl) ? pnl : 0,
        marginUsd: parseFloat(data.margin || "0") || 0,
        notionalUsd: parseFloat(data.notionalUsd || "0") || 0,
    };
}
