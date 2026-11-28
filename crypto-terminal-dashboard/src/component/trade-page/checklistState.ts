import type { ChecklistEvaluation, ChecklistItem } from "../../services/tradingTypes";

/** Same minimum as the server (ChecklistEvaluator.MIN_REASON). */
export const MIN_REASON = 5;

/** Display state of one checklist item (manual tick, or the live server check). */
export type ItemState =
    | { kind: "manual"; checked: boolean }
    | { kind: "pass" | "fail"; detail: string | null }
    | { kind: "pending"; detail: string };

export interface LiveCheck {
    /** The order form is complete enough to be checked by the server. */
    formComplete: boolean;
    /** A preview for the current form is still on its way. */
    previewing: boolean;
    evaluation: ChecklistEvaluation | null;
    previewError: string | null;
}

/** Auto items: what the live server preview says, or why it can't say yet. */
export function autoState(item: ChecklistItem, live: LiveCheck): ItemState {
    if (!live.formComplete) return { kind: "pending", detail: "lengkapi form order dulu" };
    if (live.previewing) return { kind: "pending", detail: "mengecek…" };
    const r = live.evaluation?.items.find((i) => i.itemId === item.id);
    if (!r) return { kind: "pending", detail: live.previewError ? `tidak bisa dicek: ${live.previewError}` : "belum dicek" };
    return { kind: r.passed ? "pass" : "fail", detail: r.detail };
}

export function itemStates(items: ChecklistItem[], checked: ReadonlySet<number>, live: LiveCheck): Map<number, ItemState> {
    const m = new Map<number, ItemState>();
    for (const i of items) m.set(i.id, i.auto ? autoState(i, live) : { kind: "manual", checked: checked.has(i.id) });
    return m;
}

/**
 * Why the order button is locked, or null when the checklist allows an order.
 * Auto rules still being checked don't block here — the server re-checks them
 * on Review and again on place, and the confirmation won't send if one fails.
 */
export function checklistBlocker(items: ChecklistItem[] | null, states: Map<number, ItemState>, entryReason: string): string | null {
    if (!items) return "Checklist belum dimuat";
    const manualLeft = items.filter((i) => {
        const s = states.get(i.id);
        return s?.kind === "manual" && !s.checked;
    }).length;
    if (manualLeft > 0) return `Centang ${manualLeft} item checklist lagi`;
    const failed = items.find((i) => states.get(i.id)?.kind === "fail");
    if (failed) {
        const s = states.get(failed.id) as { detail: string | null };
        return `${failed.label}${s.detail ? ` — ${s.detail}` : ""}`;
    }
    if (entryReason.trim().length < MIN_REASON) return `Tulis alasan entry (min. ${MIN_REASON} karakter)`;
    return null;
}
