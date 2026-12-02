/** Candle reduced to what ATR needs. */
export interface Ohlc {
    high: number;
    low: number;
    close: number;
}

/**
 * Average True Range the way TradingView's ATR(14) computes it: Wilder smoothing (RMA) of the true range,
 * seeded with the simple average of the first `period` true ranges. `candles` are oldest first and may end
 * with the still-forming candle (TradingView counts it too). Returns null when there are too few candles.
 */
export function wilderAtr(candles: Ohlc[], period: number): number | null {
    if (!Number.isInteger(period) || period < 1 || candles.length < period + 1) return null;
    const tr: number[] = [];
    for (let i = 1; i < candles.length; i++) {
        const c = candles[i];
        const prevClose = candles[i - 1].close;
        tr.push(Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose)));
    }
    let atr = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < tr.length; i++) atr = (atr * (period - 1) + tr[i]) / period;
    return Number.isFinite(atr) && atr > 0 ? atr : null;
}
