import { useEffect, type ReactNode } from "react";
import { api } from "../services/apiClient";
import { getCurrencyState, kursFailed, kursLoaded, kursLoading, subscribeCurrency } from "./currencyStore";
import { loadServerCurrency } from "./useCurrency";

/** How often the live USDT/IDR rate is refreshed (the Worker caches it for a minute too). */
export const KURS_REFRESH_MS = 60_000;

const reason = (e: unknown) => (e instanceof Error ? e.message.replace(/^API \d+:\s*/, "") : "gagal");

/**
 * Mounts once (inside the login gate): loads the shared currency choice and keeps the live USDT/IDR
 * rate fresh while "Kurs live" is on. All state lives in currencyStore.ts.
 */
export default function CurrencyProvider({ children }: { children: ReactNode }) {
    useEffect(() => {
        void loadServerCurrency();
    }, []);

    useEffect(() => {
        let alive = true;
        let lastAt = 0;
        const fetchKurs = async () => {
            if (!getCurrencyState().kursLive) return;
            kursLoading();
            try {
                const q = await api.getKurs();
                if (!alive) return;
                lastAt = Date.now();
                kursLoaded(q.rate, q.at, q.source);
            } catch (e) {
                if (alive) kursFailed(reason(e));
            }
        };
        void fetchKurs();
        const timer = setInterval(() => { if (!document.hidden) void fetchKurs(); }, KURS_REFRESH_MS);
        const onVisible = () => { if (!document.hidden && Date.now() - lastAt >= KURS_REFRESH_MS) void fetchKurs(); };
        document.addEventListener("visibilitychange", onVisible);
        // Turning "live" back on (calculator chip) fetches immediately instead of waiting for the next tick.
        let wasLive = getCurrencyState().kursLive;
        const unsub = subscribeCurrency(() => {
            const live = getCurrencyState().kursLive;
            const turnedOn = live && !wasLive;
            wasLive = live; // before fetching: kursLoading() below notifies this very listener again
            if (turnedOn) void fetchKurs();
        });
        return () => {
            alive = false;
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
            unsub();
        };
    }, []);

    return <>{children}</>;
}
