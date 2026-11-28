import { useEffect, useRef, useState } from "react";
import type { TickerDto } from "../../services/types";
import BtcPricePopover from "./BtcPricePopover";
import { useBtcTicker } from "./useBtcTicker";
import { num, plain, signedPct } from "./priceFormat";
import "../../style/PriceChip.scss";

const TITLE_EVERY_MS = 2000;

function titleFor(t: TickerDto | null): string | null {
    const last = num(t?.last);
    if (last === null) return null;
    const chg = num(t?.changePercent);
    const arrow = chg === null ? "" : chg >= 0 ? " ▲" : " ▼";
    return `$${Math.round(last).toLocaleString("en-US")}${arrow} · Crypto Terminal`;
}

/**
 * Navbar BTC price chip: live price + 24h change, flashes green/red on each
 * move, mirrors the price into the browser tab title, and opens the price
 * popover (details + price alerts) on click.
 */
export default function BtcPriceChip() {
    const { ticker, connected } = useBtcTicker();
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);

    const last = num(ticker?.last);
    const change = num(ticker?.changePercent);

    // Flash direction is derived from the previous price, adjusted during
    // render (no effect needed); a timeout clears it again.
    const [prev, setPrev] = useState<number | null>(null);
    const [flash, setFlash] = useState<{ dir: "up" | "down"; n: number } | null>(null);
    if (last !== null && last !== prev) {
        if (prev !== null) setFlash({ dir: last > prev ? "up" : "down", n: (flash?.n ?? 0) + 1 });
        setPrev(last);
    }
    useEffect(() => {
        if (!flash) return;
        const t = setTimeout(() => setFlash(null), 600);
        return () => clearTimeout(t);
    }, [flash]);

    // Tab title: throttled so a busy ticker doesn't rewrite it many times a second.
    const latest = useRef<TickerDto | null>(null);
    useEffect(() => {
        latest.current = ticker;
    }, [ticker]);
    useEffect(() => {
        const base = document.title;
        const update = () => {
            const title = titleFor(latest.current);
            if (title) document.title = title;
        };
        update();
        const id = setInterval(update, TITLE_EVERY_MS);
        return () => {
            clearInterval(id);
            document.title = base;
        };
    }, []);

    // Close on outside click / Escape.
    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    const state = last === null ? "loading" : !connected ? "stale" : flash ? flash.dir : "idle";

    return (
        <div className="price-chip-wrap" ref={wrapRef}>
            <button type="button" className={`price-chip ${state} ${open ? "open" : ""}`}
                    aria-haspopup="dialog" aria-expanded={open}
                    aria-label={last === null ? "Harga BTC memuat" : `Harga BTC ${plain(last)} dolar, ${signedPct(change)} 24 jam. Klik untuk detail`}
                    title={!connected && last !== null ? "Koneksi terputus — harga terakhir yang diketahui" : undefined}
                    onClick={() => setOpen((v) => !v)}>
                {!connected && last !== null && <span className="price-chip-stale-dot" aria-hidden="true" />}
                <span className="price-chip-sym">BTC</span>
                <span className="price-chip-price">{last === null ? "—" : `$${plain(last)}`}</span>
                {last === null
                    ? <span className="price-chip-muted">memuat</span>
                    : <span className={`price-chip-chg ${change !== null && change < 0 ? "neg" : "pos"}`}>{signedPct(change)}</span>}
                <svg className="price-chip-caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                    <path d={open ? "M2 6.5 L5 3.5 L8 6.5" : "M2 3.5 L5 6.5 L8 3.5"} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
            </button>
            {open && <BtcPricePopover ticker={ticker} onClose={() => setOpen(false)} />}
        </div>
    );
}
