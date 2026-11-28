import { useMemo } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../store";

/** "posId:cTime" — the journal's key for an OKX position lifecycle. Null when the row lacks either part. */
export const tradeKeyOf = (t: { posId?: unknown; cTime?: unknown } | null | undefined): string | null =>
    t && t.posId && t.cTime ? `${String(t.posId)}:${String(t.cTime)}` : null;

/** Ignored trade keys for the CURRENTLY selected wallet (empty while another wallet's list is loaded). */
export function useIgnoredTrades(): Set<string> {
    const { ids, walletIndex } = useSelector((s: RootState) => s.excluded);
    const selected = useSelector((s: RootState) => s.wallet.selectedIndex);
    return useMemo(() => new Set(walletIndex === selected ? ids : []), [ids, walletIndex, selected]);
}

/** closedPositionsHistory without the trades the user chose to ignore. */
export function useCountedClosedPositions() {
    const all = useSelector((s: RootState) => s.ws.closedPositionsHistory);
    const ignored = useIgnoredTrades();
    return useMemo(() => {
        const list = Array.isArray(all) ? all : [];
        if (ignored.size === 0) return list;
        return list.filter((t) => {
            const key = tradeKeyOf(t);
            return !key || !ignored.has(key);
        });
    }, [all, ignored]);
}
