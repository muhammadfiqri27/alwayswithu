import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { clearPairFilter, setPairFilter } from "../../store/slices/PairFilterSlice";
import { toPair } from "../../utils/pair";
import "../../style/PairFilter.scss";

interface Suggestion {
    pair: string;
    positions: number;
    orders: number;
    history: number;
    /** Typed by the user, not found in any data yet. */
    custom?: boolean;
}

const MAX_SUGGESTIONS = 8;
const compact = (s: string) => s.replace(/[^A-Z0-9]/gi, "").toUpperCase();

/**
 * Navbar pair search (combobox). Suggests pairs found in the active wallet's
 * open positions, active orders and trading history; choosing one sets the
 * global pair filter (see PairFilterSlice).
 */
export default function PairSearch() {
    const dispatch = useDispatch<AppDispatch>();
    const pair = useSelector((s: RootState) => s.pairFilter.pair);
    const { activePositions, activeOrders, closedPositionsHistory } = useSelector((s: RootState) => s.ws);

    const [query, setQuery] = useState("");
    const [focused, setFocused] = useState(false);
    const [activeIdx, setActiveIdx] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = useId();

    // pair -> how often it appears in the wallet's live data
    const index = useMemo(() => {
        const map = new Map<string, Suggestion>();
        const bump = (instId: unknown, key: "positions" | "orders" | "history") => {
            const p = toPair(typeof instId === "string" ? instId : null);
            if (!p) return;
            const e = map.get(p) ?? { pair: p, positions: 0, orders: 0, history: 0 };
            e[key]++;
            map.set(p, e);
        };
        (Array.isArray(activePositions) ? activePositions : []).forEach((x: { instId?: unknown }) => bump(x?.instId, "positions"));
        (Array.isArray(activeOrders) ? activeOrders : []).forEach((x: { instId?: unknown }) => bump(x?.instId, "orders"));
        (Array.isArray(closedPositionsHistory) ? closedPositionsHistory : []).forEach((x: { instId?: unknown }) => bump(x?.instId, "history"));
        return map;
    }, [activePositions, activeOrders, closedPositionsHistory]);

    const suggestions = useMemo<Suggestion[]>(() => {
        const q = compact(query);
        const ranked = [...index.values()]
            .filter((s) => !q || compact(s.pair).includes(q))
            .sort((a, b) => {
                // prefix matches first, then live positions/orders, then history volume
                const pa = q && compact(a.pair).startsWith(q) ? 1 : 0;
                const pb = q && compact(b.pair).startsWith(q) ? 1 : 0;
                return pb - pa || (b.positions + b.orders) - (a.positions + a.orders) || b.history - a.history || a.pair.localeCompare(b.pair);
            })
            .slice(0, MAX_SUGGESTIONS);
        const typed = q.length >= 2 ? toPair(query) : null;
        if (typed && !ranked.some((s) => s.pair === typed)) {
            ranked.push({ pair: typed, positions: 0, orders: 0, history: 0, custom: true });
        }
        return ranked;
    }, [index, query]);

    const open = focused && suggestions.length > 0;
    const safeIdx = Math.min(activeIdx, Math.max(0, suggestions.length - 1));

    const choose = (p: string | null) => {
        if (p) dispatch(setPairFilter(p));
        setQuery("");
        setActiveIdx(0);
        inputRef.current?.blur();
    };

    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIdx((i) => Math.max(i - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            choose(open ? suggestions[safeIdx]?.pair ?? toPair(query) : toPair(query));
        } else if (e.key === "Escape") {
            setQuery("");
            inputRef.current?.blur();
        }
    };

    const describe = (s: Suggestion) => {
        if (s.custom) return "cari pair ini";
        const parts = [];
        if (s.positions) parts.push(`${s.positions} posisi`);
        if (s.orders) parts.push(`${s.orders} order`);
        if (s.history) parts.push(`${s.history} riwayat`);
        return parts.join(" · ");
    };

    return (
        <div className={`pair-search ${pair ? "has-filter" : ""}`}>
            <input
                ref={inputRef}
                className="nav-search"
                type="text"
                role="combobox"
                aria-label="Cari pair"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={open ? `${listId}-${safeIdx}` : undefined}
                placeholder={pair ? `Filter: ${pair}` : "Search pair... (BTC/USDT)"}
                value={query}
                autoComplete="off"
                spellCheck={false}
                maxLength={30}
                onChange={(e) => { setQuery(e.target.value); setActiveIdx(0); }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={onKeyDown}
            />
            {pair && !query && (
                <button type="button" className="pair-search-clear" onClick={() => dispatch(clearPairFilter())}
                        aria-label={`Hapus filter pair ${pair}`} title="Hapus filter">×</button>
            )}
            {open && (
                <ul id={listId} role="listbox" className="pair-search-list" aria-label="Saran pair">
                    {suggestions.map((s, i) => (
                        <li key={s.pair} id={`${listId}-${i}`} role="option" aria-selected={i === safeIdx}
                            className={`${i === safeIdx ? "active" : ""} ${s.pair === pair ? "current" : ""}`}
                            // mousedown (not click) so the input keeps focus until the choice lands
                            onMouseDown={(e) => { e.preventDefault(); choose(s.pair); }}
                            onMouseEnter={() => setActiveIdx(i)}>
                            <span className="pair-search-pair">{s.pair}</span>
                            <span className="pair-search-meta">{describe(s)}</span>
                            {s.pair === pair && <span className="pair-search-on">aktif</span>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
