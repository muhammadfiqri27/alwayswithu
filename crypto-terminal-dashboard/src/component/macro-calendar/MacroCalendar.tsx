import { useEffect, useMemo, useState } from "react";
import { api } from "../../services/apiClient";
import type { MacroEventDto } from "../../services/types";
import "../../style/MacroCalendar.scss";

// FINNHUB_SETUP_URL points people at the exact free-key signup page rather
// than making them go find it — this message only shows up once, the first
// time someone runs the backend without the key set.
const FINNHUB_SETUP_URL = "https://finnhub.io/register";

/**
 * Upcoming macro-economic events (CPI, PPI, NFP, FOMC, GDP, etc) for roughly
 * the next two weeks. The backend (MacroCalendarService, via Finnhub) already
 * drops everything below HIGH impact, so this widget doesn't do any of its
 * own filtering — it just renders what it's given, sorted chronologically.
 *
 * Not wallet-scoped and not part of the live poll — this is public market data
 * that barely changes within an hour (the backend refreshes its own cache on
 * a schedule), so a single fetch on mount is enough; reload the page for a
 * fresh pull.
 */

// Finnhub event times come as "YYYY-MM-DD HH:mm:ss" in UTC with no offset —
// parse them as UTC explicitly so "08:30" always means what Finnhub actually
// meant, not whatever timezone a bare Date() guess would land on.
function parseEventTime(raw?: string): Date | null {
    if (!raw) return null;
    const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
    const withZone = iso.endsWith("Z") || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`;
    const d = new Date(withZone);
    return Number.isNaN(d.getTime()) ? null : d;
}

function formatEventTime(d: Date | null, raw?: string): string {
    if (!d) return raw || "—";
    return d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function fmtFigure(v?: number, unit?: string): string {
    if (v === undefined || v === null || Number.isNaN(v)) return "—";
    return `${v}${unit || ""}`;
}

function MacroCalendar() {
    const [events, setEvents] = useState<MacroEventDto[]>([]);
    // null = not known yet (still loading / never resolved) — only render the
    // "not configured" state once the backend has explicitly said so, so a
    // slow first load doesn't flash a false "not configured" before the real
    // answer comes back.
    const [configured, setConfigured] = useState<boolean | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        api.getMacroCalendar()
            .then((data) => {
                if (cancelled) return;
                setEvents(Array.isArray(data?.events) ? data.events : []);
                setConfigured(!!data?.configured);
                setError(null);
            })
            .catch((e: unknown) => {
                if (cancelled) return;
                setError(e instanceof Error ? e.message : "Gagal mengambil kalender makro");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // Frozen at mount rather than re-evaluated every render — this only
    // drives the "already released" dim styling, doesn't need to tick live.
    const now = useMemo(() => Date.now(), []);

    return (
        <div className="macro-cal-wrapper">
            <div className="mc-top-bar">
                <span className="section-title">MACRO CALENDAR</span>
                <span className="mc-sub">High impact only</span>
            </div>

            <div className="mc-list">
                {loading ? (
                    <div className="mc-empty">Loading…</div>
                ) : error ? (
                    <div className="mc-empty">{error}</div>
                ) : configured === false ? (
                    <div className="mc-empty">
                        Macro calendar not set up yet — add a free Finnhub API key as{" "}
                        <code>FINNHUB_API_KEY</code> on the backend and restart it.
                        <br />
                        <a href={FINNHUB_SETUP_URL} target="_blank" rel="noreferrer">
                            Get a free key →
                        </a>
                    </div>
                ) : events.length === 0 ? (
                    <div className="mc-empty">No high-impact events in the next 2 weeks</div>
                ) : (
                    events.map((ev, idx) => {
                        const d = parseEventTime(ev.time);
                        const isPast = d ? d.getTime() < now : false;
                        return (
                            <div key={`${ev.event}-${ev.time}-${idx}`} className={`mc-item${isPast ? " past" : ""}`}>
                                <div className="mc-row1">
                                    <span className="mc-country">{ev.country || "—"}</span>
                                    <span className="mc-event">{ev.event || "Unknown event"}</span>
                                    <span className="mc-badge">HIGH</span>
                                </div>
                                <div className="mc-row2">
                                    <span className="mc-time">{formatEventTime(d, ev.time)}</span>
                                    <span className="mc-figures">
                                        <span className="mc-fig">
                                            <span className="lbl">Act</span> {fmtFigure(ev.actual, ev.unit)}
                                        </span>
                                        <span className="mc-fig">
                                            <span className="lbl">Est</span> {fmtFigure(ev.estimate, ev.unit)}
                                        </span>
                                        <span className="mc-fig">
                                            <span className="lbl">Prev</span> {fmtFigure(ev.previous, ev.unit)}
                                        </span>
                                    </span>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}

export default MacroCalendar;
