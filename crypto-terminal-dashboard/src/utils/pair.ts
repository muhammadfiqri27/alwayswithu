/**
 * Pair helpers for the navbar pair search/filter.
 * Canonical form is "BASE-QUOTE" in upper case, e.g. "BTC-USDT".
 */

const QUOTES = ["USDT", "USDC", "USD"];

/**
 * "BTC-USDT-SWAP" / "btc/usdt" / "BTCUSDT" / "btc_usdt" -> "BTC-USDT".
 * A bare coin ("btc") becomes "BTC-USDT". Returns null for empty/garbage input.
 */
export function toPair(raw: string | null | undefined): string | null {
    if (!raw) return null;
    let s = raw.trim().toUpperCase().replace(/-SWAP$/, "").replace(/[\s/_:]+/g, "-");
    s = s.replace(/[^A-Z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
    if (!s) return null;
    if (QUOTES.includes(s)) return null; // just "usdt" is not a pair
    if (!s.includes("-")) {
        const quote = QUOTES.find((q) => s.length > q.length && s.endsWith(q));
        s = quote ? `${s.slice(0, -quote.length)}-${quote}` : `${s}-USDT`;
    }
    const [base, quote] = s.split("-");
    return base && quote && base.length <= 20 && quote.length <= 10 ? `${base}-${quote}` : null;
}

/** True when an OKX instId / journal symbol belongs to the canonical pair. */
export function matchesPair(instIdOrSymbol: string | null | undefined, pair: string | null): boolean {
    if (!pair) return true;
    return toPair(instIdOrSymbol) === pair;
}
