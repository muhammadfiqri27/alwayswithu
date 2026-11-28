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
 * Per-wallet STOMP topics for account data ("/topic/w{index}/positions" etc.),
 * so each sub-account's stream stays separate. Must match backend Topics.forWallet.
 */
export const walletTopics = (walletIndex: number) => ({
    positions: `/topic/w${walletIndex}/positions`,
    orders: `/topic/w${walletIndex}/orders`,
    balance: `/topic/w${walletIndex}/balance`,
    portfolio: `/topic/w${walletIndex}/portfolio`,
    alerts: `/topic/w${walletIndex}/alerts`,
});

/** STOMP topics published by the backend. Account topics above are per wallet; ticker/cvd are global. */
export const TOPICS = {
    ticker: "/topic/ticker",
    cvd: "/topic/cvd",
    positions: "/topic/positions",
    orders: "/topic/orders",
    balance: "/topic/balance",
    portfolio: "/topic/portfolio",
    alerts: "/topic/alerts",
} as const;
