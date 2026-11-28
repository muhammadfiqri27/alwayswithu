/**
 * Process realtime trade into signed BTC delta volume.
 *
 * +BTC  => aggressive buyer
 * -BTC  => aggressive seller
 *
 * Supported:
 * - Binance  : aggTrade stream
 * - OKX      : trades channel (SWAP & spot)
 * - Bybit    : publicTrade stream
 */

const WHALE_THRESHOLD_BTC = 10;

function safeNumber(value: unknown): number {
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
}

function logWhale(exchange: string, side: string, btcVol: number, raw: unknown): void {
    if (btcVol >= WHALE_THRESHOLD_BTC) {
        console.log(`[WHALE][${exchange}] ${side} ${btcVol.toFixed(4)} BTC`, raw);
    }
}

function signedDelta(side: string, btcVol: number): number {
    return side === "buy" ? btcVol : -btcVol;
}

// ─────────────────────────────────────────────────────────────────────────────

type BinanceAggTrade = { q: string; m: boolean };

function processBinance(data: unknown): number {
    const d = data as BinanceAggTrade;
    const qty = safeNumber(d?.q);
    const side = d?.m ? "sell" : "buy"; // m=true => buyer is maker => aggressive sell
    logWhale("binance", side, qty, data);
    return signedDelta(side, qty);
}

// ─────────────────────────────────────────────────────────────────────────────

type OKXTrade = { instId: string; sz: string; px: string; side: string };
type OKXMessage = { data: OKXTrade[] };

function processOKX(data: unknown): number {
    const trades = (data as OKXMessage)?.data;
    if (!Array.isArray(trades)) return 0;

    let total = 0;

    for (const trade of trades) {
        const instId = trade.instId ?? "";
        const sz = safeNumber(trade.sz);
        const px = safeNumber(trade.px);
        const side = trade.side?.toLowerCase();

        if (!side) continue;

        let btcVol: number;

        if (instId.endsWith("-SWAP")) {
            // sz = USD notional, divide by price to get BTC
            if (px <= 0) continue;
            btcVol = sz / px;
        } else {
            // Spot: sz is already BTC quantity
            btcVol = sz;
        }

        if (btcVol <= 0) continue;

        logWhale("okx", side, btcVol, trade);
        total += signedDelta(side, btcVol);
    }

    return total;
}

// ─────────────────────────────────────────────────────────────────────────────

type BybitTrade = { v: string; S: "Buy" | "Sell" };
type BybitMessage = { data: BybitTrade[] };

function processBybit(data: unknown): number {
    const trades = (data as BybitMessage)?.data;
    if (!Array.isArray(trades)) return 0;

    let total = 0;

    for (const trade of trades) {
        const qty = safeNumber(trade.v);
        const side = trade.S === "Buy" ? "buy" : "sell";
        if (qty <= 0) continue;
        logWhale("bybit", side, qty, trade);
        total += signedDelta(side, qty);
    }

    return total;
}

// ─────────────────────────────────────────────────────────────────────────────

function processTradeDelta(exchange: string, data: unknown): number {
    try {
        switch (exchange) {
            case "binance": return processBinance(data);
            case "okx": return processOKX(data);
            case "bybit": return processBybit(data);
            default: return 0;
        }
    } catch (err) {
        console.error(`[processTradeDelta][${exchange}]`, err);
        return 0;
    }
}

export default processTradeDelta;
