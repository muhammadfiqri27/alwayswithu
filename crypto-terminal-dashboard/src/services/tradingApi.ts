import { apiFetch } from "./http";
import { getWalletIndex } from "./walletState";
import type {
    ChecklistItem,
    ChecklistItemInput,
    ClosePositionInput,
    OrderResult,
    PlaceOrderInput,
    PreviewResponse,
    TradingStatus,
} from "./tradingTypes";

/** Error carrying the backend's detail + validation errors for the order ticket. */
export class TradingApiError extends Error {
    readonly status: number;
    readonly errors: string[];

    constructor(status: number, message: string, errors: string[] = []) {
        super(message);
        this.name = "TradingApiError";
        this.status = status;
        this.errors = errors;
    }
}

const q = (walletIndex?: number) => `walletIndex=${walletIndex ?? getWalletIndex()}`;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
        res = await apiFetch(path, init);
    } catch {
        throw new TradingApiError(0, "Tidak bisa terhubung ke server");
    }
    if (!res.ok) {
        let detail = res.statusText;
        let errors: string[] = [];
        try {
            const body = await res.json();
            detail = body?.detail || detail;
            errors = body?.validationErrors || Object.values(body?.errors || {});
        } catch {
            /* non-JSON */
        }
        throw new TradingApiError(res.status, detail, errors);
    }
    return (await res.json()) as T;
}

/** Fresh idempotency key for one order ticket (32 hex chars, cryptographically random). */
export function newClientOrderId(): string {
    // localhost is a secure context, so crypto.randomUUID is always available.
    return crypto.randomUUID().replace(/-/g, "");
}

export const tradingApi = {
    status: (walletIndex?: number) => call<TradingStatus>(`/api/trading/status?${q(walletIndex)}`),

    preview: (body: PlaceOrderInput, walletIndex?: number) =>
        call<PreviewResponse>(`/api/trading/orders/preview?${q(walletIndex)}`, { method: "POST", body: JSON.stringify(body) }),

    place: (body: PlaceOrderInput, walletIndex?: number) =>
        call<OrderResult>(`/api/trading/orders?${q(walletIndex)}`, { method: "POST", body: JSON.stringify(body) }),

    closePosition: (body: ClosePositionInput, walletIndex?: number) =>
        call<OrderResult>(`/api/trading/positions/close?${q(walletIndex)}`, { method: "POST", body: JSON.stringify(body) }),

    /** Pre-trade checklist rules (global, not per wallet). */
    checklist: () => call<ChecklistItem[]>("/api/trading/checklist"),

    saveChecklist: (items: ChecklistItemInput[]) =>
        call<ChecklistItem[]>("/api/trading/checklist", { method: "PUT", body: JSON.stringify({ items }) }),

    setHalted: (halted: boolean, reason?: string, walletIndex?: number) =>
        call<TradingStatus>(`/api/trading/halt?${q(walletIndex)}`, {
            method: "POST",
            body: JSON.stringify({ halted, reason: reason ?? null }),
        }),
};
