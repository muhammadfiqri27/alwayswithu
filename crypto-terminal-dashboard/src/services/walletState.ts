import { APP_CONFIG } from "../config/AppConfig";

/**
 * The wallet (OKX sub-account) the whole UI is looking at. Kept outside React
 * so plain API helpers (apiClient, journalApi, tradingApi) can read it as
 * their default walletIndex. The Redux wallet slice mirrors it for rendering.
 *
 * The choice is remembered per browser (a convenience only — the backend
 * never trusts it for anything beyond picking which account to show).
 */

const STORAGE_KEY = "ctd-wallet-index";

function readStored(): number {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const n = raw === null ? NaN : Number(raw);
        return Number.isInteger(n) && n >= 0 ? n : APP_CONFIG.defaultWalletIndex;
    } catch {
        return APP_CONFIG.defaultWalletIndex;
    }
}

let current = readStored();

export function getWalletIndex(): number {
    return current;
}

export function setWalletIndex(index: number): void {
    current = index;
    try {
        window.localStorage.setItem(STORAGE_KEY, String(index));
    } catch {
        /* storage unavailable — keep in memory only */
    }
}
