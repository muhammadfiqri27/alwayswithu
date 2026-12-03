import { useEffect } from "react";
import { dismissFresh, liveTickNow, refreshScreener, signalTitle, startLive, useScreener } from "../../screener/screenerStore";
import "../../style/Screener.scss";

const POLL_MS = 60_000;
const TOAST_MS = 20_000;

/**
 * App-wide, mounted once after login: reads the cron's alerts once a minute, runs the 10-second live pump check
 * (both only while the dashboard is visible) and shows new alerts as toasts on any page.
 */
export default function ScreenerAlerts() {
    const { fresh } = useScreener();

    useEffect(() => {
        // settings first, so the live check knows whether it is on and the pump threshold
        void refreshScreener().then(() => liveTickNow());
        const stopLive = startLive();
        const tick = () => { if (document.visibilityState === "visible") void refreshScreener(); };
        const onVisible = () => {
            tick();
            if (document.visibilityState === "visible") void liveTickNow();
        };
        const id = window.setInterval(tick, POLL_MS);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            window.clearInterval(id);
            document.removeEventListener("visibilitychange", onVisible);
            stopLive();
        };
    }, []);

    // Each toast goes away on its own after a while; the card keeps the full list.
    useEffect(() => {
        if (fresh.length === 0) return;
        const id = window.setTimeout(() => dismissFresh(), TOAST_MS);
        return () => window.clearTimeout(id);
    }, [fresh]);

    if (fresh.length === 0) return null;
    return (
        <div className="scr-toasts" role="status" aria-live="polite">
            {fresh.map((s) => (
                <button key={`${s.ts}-${s.sym}`} type="button" className={`scr-toast ${s.kind}`}
                        onClick={() => dismissFresh(s.ts, s.sym)} title="Tutup">
                    <span className="scr-toast-title">{signalTitle(s)}</span>
                    <span className="scr-toast-sub">{s.live ? "⚡ Live" : "Screener"} · cek chart dulu, bukan sinyal entry</span>
                </button>
            ))}
        </div>
    );
}
