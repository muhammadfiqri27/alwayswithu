import { useEffect } from "react";
import { dismissFresh, refreshScreener, signalTitle, useScreener } from "../../screener/screenerStore";
import "../../style/Screener.scss";

const POLL_MS = 60_000;
const TOAST_MS = 20_000;

/**
 * App-wide: polls the screener once a minute while the dashboard is visible (the Worker scans every 5 minutes)
 * and shows new alerts as toasts on any page. Mounted once, after login.
 */
export default function ScreenerAlerts() {
    const { fresh } = useScreener();

    useEffect(() => {
        void refreshScreener();
        const tick = () => { if (document.visibilityState === "visible") void refreshScreener(); };
        const id = window.setInterval(tick, POLL_MS);
        document.addEventListener("visibilitychange", tick);
        return () => {
            window.clearInterval(id);
            document.removeEventListener("visibilitychange", tick);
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
                    <span className="scr-toast-sub">Screener short · cek chart dulu, bukan sinyal entry</span>
                </button>
            ))}
        </div>
    );
}
