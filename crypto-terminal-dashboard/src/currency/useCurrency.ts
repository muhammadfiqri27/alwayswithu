import { useCallback, useSyncExternalStore } from "react";
import { api } from "../services/apiClient";
import { adoptServerCurrency, getCurrencyState, setCurrencyLocal, setSync, subscribeCurrency, type CurrencySnapshot } from "./currencyStore";
import { fmtMoney, type Currency, type MoneyOpts } from "./format";

export interface CurrencyApi extends CurrencySnapshot {
    /** Format a USD/USDT amount in the chosen currency. */
    fmt: (usd: number, o?: MoneyOpts) => string;
    setCurrency: (c: Currency) => void;
}

/** Pull the choice the bot/dashboard saved on the Worker (server wins; it is shared with the bot). */
export async function loadServerCurrency(): Promise<void> {
    try {
        const r = await api.getCurrency();
        if (r.synced) adoptServerCurrency(r.currency);
        else setSync("local");
    } catch {
        setSync("error");
    }
}

/** Switch instantly, then save it on the Worker so the Telegram bot follows. */
export function chooseCurrency(c: Currency): void {
    setCurrencyLocal(c);
    api.setCurrency(c).then(
        (r) => setSync(r.synced ? "synced" : "local"),
        (e: unknown) => setSync(e instanceof Error && /^API 409/.test(e.message) ? "local" : "error"),
    );
}

/** Subscribe a component to the display currency; re-renders when it or the rate changes. */
export function useCurrency(): CurrencyApi {
    const snap = useSyncExternalStore(subscribeCurrency, getCurrencyState, getCurrencyState);
    const fmt = useCallback((usd: number, o?: MoneyOpts) => fmtMoney(usd, snap.money, o), [snap.money]);
    return { ...snap, fmt, setCurrency: chooseCurrency };
}
