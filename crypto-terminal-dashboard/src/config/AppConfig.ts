/**
 * Frontend runtime config. The browser only knows the Worker URL — no exchange
 * credentials are ever present client-side (OKX signing happens in the Worker).
 * Values come from Vite env (.env locally, the Pages workflow in production).
 */
export const APP_CONFIG = {
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8787",
    defaultInstId: import.meta.env.VITE_DEFAULT_INST_ID || "BTC-USDT-SWAP",
    defaultWalletIndex: Number(import.meta.env.VITE_DEFAULT_WALLET_INDEX ?? 0),
};

/**
 * Per-wallet topic names for account data ("/topic/w{index}/positions" etc.), so each account's
 * updates stay separate. They are just keys inside the browser (see services/liveClient.ts):
 * the data behind them is polled from the Worker's GET /api/live.
 */
export const walletTopics = (walletIndex: number) => ({
    positions: `/topic/w${walletIndex}/positions`,
    orders: `/topic/w${walletIndex}/orders`,
    balance: `/topic/w${walletIndex}/balance`,
    portfolio: `/topic/w${walletIndex}/portfolio`,
});

/** Market topic fed by OKX's public WebSocket (no key involved). Global, not per wallet. */
export const TOPICS = {
    ticker: "/topic/ticker",
} as const;
