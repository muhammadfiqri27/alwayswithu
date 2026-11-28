import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { markAlertRead, markAllAlertsRead, sendTestAlert } from "../../store/slices/WebSocketSlice";
import type { AlertDto } from "../../services/types";
import "../../style/NotificationBell.scss";

type Severity = "critical" | "warning" | "price";

const severityOf = (type?: string): Severity =>
    type === "PRICE_ALERT" ? "price" : type === "LIQUIDATION_CRITICAL" ? "critical" : "warning";

const SEVERITY_LABEL: Record<Severity, string> = { critical: "CRITICAL", warning: "WARNING", price: "ALERT HARGA" };
const TOAST_LABEL: Record<Severity, string> = { critical: "⚠ CRITICAL", warning: "⚠ WARNING", price: "◆ ALERT HARGA" };

const formatRelativeTime = (iso?: string | null) => {
    if (!iso) return "—";
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return "—";
    const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
    if (diffSec < 60) return "baru saja";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m lalu`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h lalu`;
    return `${Math.floor(diffSec / 86400)}d lalu`;
};

const cleanSymbol = (instId?: string) => (instId || "—").replace("-SWAP", "");

/**
 * Bell icon (mounted in the navbar top-right) + dropdown history panel +
 * a fixed top-right toast stack for newly-arrived alerts.
 *
 * Data source: `state.ws.alerts` — seeded once via `fetchAlerts()` (REST,
 * dispatched in MyPortfolio's bootstrap effect) and kept live via the
 * `/topic/alerts` STOMP push (see OkxWsServices.tsx -> wsActions.receiveAlert).
 * This component only renders/dispatches; it doesn't fetch on its own so it
 * can be mounted anywhere without triggering duplicate requests.
 */
export default function NotificationBell() {
    const dispatch = useDispatch<AppDispatch>();
    const { alerts, alertsLoading } = useSelector((state: RootState) => state.ws);
    const [open, setOpen] = useState(false);
    const [toasts, setToasts] = useState<AlertDto[]>([]);
    const [sending, setSending] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const seenIds = useRef<Set<number> | null>(null);
    const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

    const unreadCount = alerts.filter((a) => !a.readAt).length;

    // Toast only alerts that show up *after* the first snapshot — otherwise
    // reloading the page with old unread alerts would fire a toast storm.
    useEffect(() => {
        if (seenIds.current === null) {
            seenIds.current = new Set(alerts.map((a) => a.id));
            return;
        }
        const fresh = alerts.filter((a) => !seenIds.current!.has(a.id));
        if (fresh.length === 0) return;

        fresh.forEach((a) => seenIds.current!.add(a.id));
        setToasts((prev) => [...fresh, ...prev].slice(0, 4));
        fresh.forEach((a) => {
            const t = setTimeout(() => {
                setToasts((prev) => prev.filter((x) => x.id !== a.id));
                timers.current.delete(a.id);
            }, 8000);
            timers.current.set(a.id, t);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [alerts]);

    useEffect(() => {
        const activeTimers = timers.current;
        return () => {
            activeTimers.forEach((t) => clearTimeout(t));
        };
    }, []);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const dismissToast = (id: number) => {
        const t = timers.current.get(id);
        if (t) clearTimeout(t);
        timers.current.delete(id);
        setToasts((prev) => prev.filter((x) => x.id !== id));
    };

    const handleRowClick = (a: AlertDto) => {
        if (!a.readAt) dispatch(markAlertRead(a.id));
    };

    const handleMarkAllRead = () => dispatch(markAllAlertsRead());

    const handleTest = async () => {
        setSending(true);
        try {
            await dispatch(sendTestAlert()).unwrap();
        } catch {
            /* surfaced via alertsError if needed; keep the bell UI quiet */
        } finally {
            setSending(false);
        }
    };

    return (
        <>
            <div className="notif-bell-wrap" ref={containerRef}>
                <div className={`nav-icon notif-bell ${open ? "active" : ""}`} onClick={() => setOpen((o) => !o)}>
                    {/* Inline SVG on purpose: this project never actually links an icon
                        font (the old `ti ti-bell` class had no CSS/webfont behind it
                        anywhere, so it rendered as an empty box) — an inline SVG has
                        zero external dependency and can't silently fail to load. */}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {unreadCount > 0 && <span className="badge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
                </div>

                {open && (
                    <div className="notif-panel">
                        <div className="notif-panel-head">
                            <span className="notif-panel-title">Notifications</span>
                            <div className="notif-head-actions">
                                <button className="notif-test-btn-sm" onClick={handleTest} disabled={sending}>
                                    {sending ? "..." : "🧪 Test"}
                                </button>
                                {unreadCount > 0 && (
                                    <button className="notif-markall" onClick={handleMarkAllRead}>
                                        Mark all read
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="notif-panel-body">
                            {alertsLoading && alerts.length === 0 ? (
                                <div className="notif-empty">Memuat notifikasi...</div>
                            ) : alerts.length === 0 ? (
                                <div className="notif-empty">
                                    <span className="notif-empty-icon">🔔</span>
                                    Belum ada notifikasi.
                                    <span className="notif-empty-sub">
                                        Muncul di sini kalau posisi mendekati liquidation, atau alert harga BTC kamu kena.
                                    </span>
                                </div>
                            ) : (
                                alerts.slice(0, 30).map((a) => {
                                    const sev = severityOf(a.type);
                                    return (
                                        <div
                                            key={a.id}
                                            className={`notif-row ${sev} ${!a.readAt ? "unread" : ""}`}
                                            onClick={() => handleRowClick(a)}
                                        >
                                            <span className={`notif-dot ${sev}`} />
                                            <div className="notif-row-content">
                                                <div className="notif-row-top">
                                                    <span className="notif-symbol">{cleanSymbol(a.internalSymbol)}</span>
                                                    {a.posSide && (
                                                        <span className={`notif-side ${a.posSide === "long" ? "lng" : "sht"}`}>
                                                            {a.posSide.toUpperCase()}
                                                        </span>
                                                    )}
                                                    <span className={`notif-sev-tag ${sev}`}>
                                                        {SEVERITY_LABEL[sev]}
                                                    </span>
                                                </div>
                                                <div className="notif-msg">{a.message}</div>
                                                <div className="notif-row-bottom">
                                                    {a.distancePct != null && (
                                                        <span className="notif-distance">{a.distancePct}% to liq</span>
                                                    )}
                                                    <span className="notif-time">{formatRelativeTime(a.triggeredAt)}</span>
                                                </div>
                                            </div>
                                            {!a.readAt && <span className="notif-unread-mark" />}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}
            </div>

            <div className="notif-toast-stack">
                {toasts.map((t) => {
                    const sev = severityOf(t.type);
                    return (
                        <div key={t.id} className={`notif-toast ${sev}`}>
                            <span className={`notif-toast-dot ${sev}`} />
                            <div className="notif-toast-body">
                                <div className="notif-toast-top">
                                    <span className={`notif-toast-tag ${sev}`}>
                                        {TOAST_LABEL[sev]}
                                    </span>
                                    <span className="notif-toast-symbol">{cleanSymbol(t.internalSymbol)}</span>
                                </div>
                                <div className="notif-toast-msg">{t.message}</div>
                            </div>
                            <button className="notif-toast-close" onClick={() => dismissToast(t.id)} aria-label="Tutup">
                                ✕
                            </button>
                        </div>
                    );
                })}
            </div>
        </>
    );
}
