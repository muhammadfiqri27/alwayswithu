import { apiFetch } from "./http";
import { getWalletIndex } from "./walletState";
import type {
    ImportResult,
    JournalFilters,
    JournalMeta,
    JournalStats,
    JournalTrade,
    JournalTradeInput,
    OkxJournalInput,
    OkxPositionCandidate,
    OverallFilters,
    OverallStats,
    OverallTrade,
    PlanVsActual,
    TradeExclusionResult,
} from "./journalTypes";

/**
 * REST client for the trade journal. Kept separate from apiClient.ts so the
 * journal feature can evolve without touching the terminal's client.
 */

const BASE = "/api/trade-journal";

/** Error carrying the backend's RFC 7807 detail + per-field validation errors. */
export class JournalApiError extends Error {
    readonly status: number;
    readonly fieldErrors: Record<string, string>;

    constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
        super(message);
        this.name = "JournalApiError";
        this.status = status;
        this.fieldErrors = fieldErrors;
    }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
        res = await apiFetch(`${BASE}${path}`, init);
    } catch {
        throw new JournalApiError(0, "Tidak bisa terhubung ke server. Cek koneksi internet.");
    }

    if (!res.ok) {
        let detail = res.statusText;
        let fieldErrors: Record<string, string> = {};
        try {
            const body = await res.json();
            detail = body?.detail || detail;
            fieldErrors = body?.errors || {};
        } catch {
            /* non-JSON error body — keep statusText */
        }
        throw new JournalApiError(res.status, detail, fieldErrors);
    }

    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
}

function query(walletIndex: number | undefined, extra: Record<string, string | number | undefined> = {}): string {
    const params = new URLSearchParams();
    params.set("walletIndex", String(walletIndex ?? getWalletIndex()));
    Object.entries(extra).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== "") params.set(k, String(v));
    });
    return params.toString();
}

const filterParams = (f: JournalFilters) => ({
    from: f.from,
    to: f.to,
    symbol: f.symbol,
    side: f.side,
    status: f.status,
    setup: f.setup,
    tag: f.tag,
});

/** Query string for the combined (all-wallet) endpoints — no walletIndex. */
function overallQuery(f: OverallFilters, extra: Record<string, string> = {}): string {
    const params = new URLSearchParams();
    if (f.from) params.set("from", f.from);
    if (f.wallets) {
        // An empty selection must still mean "none", not "all": -1 matches no wallet.
        (f.wallets.length ? f.wallets : [-1]).forEach((w) => params.append("wallets", String(w)));
    }
    Object.entries(extra).forEach(([k, v]) => params.set(k, v));
    return params.toString();
}

export const journalApi = {
    listTrades: (filters: JournalFilters = {}, walletIndex?: number) =>
        request<JournalTrade[]>(`/trades?${query(walletIndex, filterParams(filters))}`),

    createTrade: (body: JournalTradeInput, walletIndex?: number) =>
        request<JournalTrade>(`/trades?${query(walletIndex)}`, { method: "POST", body: JSON.stringify(body) }),

    updateTrade: (id: number, body: JournalTradeInput, walletIndex?: number) =>
        request<JournalTrade>(`/trades/${id}?${query(walletIndex)}`, { method: "PUT", body: JSON.stringify(body) }),

    deleteTrade: (id: number, walletIndex?: number) =>
        request<void>(`/trades/${id}?${query(walletIndex)}`, { method: "DELETE" }),

    getStats: (filters: JournalFilters = {}, walletIndex?: number) => {
        const { status: _ignored, ...rest } = filterParams(filters);
        void _ignored; // stats endpoint always splits open vs closed itself
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jakarta";
        return request<JournalStats>(`/stats?${query(walletIndex, { ...rest, tz })}`);
    },

    getMeta: (walletIndex?: number) => request<JournalMeta>(`/meta?${query(walletIndex)}`),

    /** "Rencana vs Aktual": closed trades replayed against their SL/TP. Call again while `pending > 0`. */
    getPlanVsActual: (filters: JournalFilters = {}, walletIndex?: number) => {
        const { status: _ignored, ...rest } = filterParams(filters);
        void _ignored; // always closed trades
        return request<PlanVsActual>(`/plan-vs-actual?${query(walletIndex, rest)}`);
    },

    /** Closed OKX positions for the picker (newest first, flagged when already journaled). */
    listOkxPositions: (maxPages = 3, walletIndex?: number) =>
        request<OkxPositionCandidate[]>(`/okx/positions?${query(walletIndex, { maxPages })}`),

    /** Journal one OKX position + review; trade numbers are re-read from OKX by the backend. */
    createFromOkx: (body: OkxJournalInput, walletIndex?: number) =>
        request<JournalTrade>(`/okx/trades?${query(walletIndex)}`, { method: "POST", body: JSON.stringify(body) }),

    /**
     * Tie a manual trade to an OKX position. The returned trade has a different
     * id when the position was already imported (the manual row was merged into it).
     */
    linkOkx: (id: number, externalId: string, walletIndex?: number) =>
        request<JournalTrade>(`/trades/${id}/link-okx?${query(walletIndex)}`, {
            method: "POST",
            body: JSON.stringify({ externalId }),
        }),

    /** Combined statistics of every (non-demo) wallet. */
    getOverall: (filters: OverallFilters = {}) => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jakarta";
        return request<OverallStats>(`/overall?${overallQuery(filters, { tz })}`);
    },

    /** Closed trades of every (non-demo) wallet, newest exit first, each tagged with its wallet. */
    getOverallTrades: (filters: OverallFilters = {}) =>
        request<OverallTrade[]>(`/overall/trades?${overallQuery(filters)}`),

    /** Ignore / un-ignore one journal trade in every statistic. */
    setExcluded: (id: number, excluded: boolean, walletIndex?: number) =>
        request<JournalTrade>(`/trades/${id}/exclude?${query(walletIndex)}`, {
            method: "POST",
            body: JSON.stringify({ excluded }),
        }),

    /** "posId:cTime" ids the user ignored — the Terminal hides these. */
    getExcludedOkxIds: (walletIndex?: number) => request<string[]>(`/okx/excluded?${query(walletIndex)}`),

    /** Ignore / un-ignore OKX trades by "posId:cTime" (the backend imports missing ones first). */
    setOkxExcluded: (externalIds: string[], excluded: boolean, walletIndex?: number) =>
        request<TradeExclusionResult>(`/okx/exclude?${query(walletIndex)}`, {
            method: "POST",
            body: JSON.stringify({ externalIds, excluded }),
        }),

    importOkx: (maxPages = 5, walletIndex?: number) =>
        request<ImportResult>(`/import/okx?${query(walletIndex, { maxPages })}`, { method: "POST" }),
};
