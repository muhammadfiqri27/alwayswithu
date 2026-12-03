/**
 * Journal notes store: wraps the Worker's /api/journal endpoint.
 * Notes are keyed by OKX posId (ClosedTrade.key).
 * Components subscribe via `useJournal()`.
 */
import { useSyncExternalStore } from "react";
import { api } from "../services/apiClient";
import type { JournalData, JournalNote } from "../services/types";

export interface JournalState {
    notes: JournalData;
    /** Initial fetch pending. */
    loading: boolean;
    /** Last fetch error. */
    error: string | null;
    /** Save/delete in flight. */
    saving: boolean;
    saveError: string | null;
}

let state: JournalState = {
    notes: {},
    loading: false,
    error: null,
    saving: false,
    saveError: null,
};

const listeners = new Set<() => void>();
const emit = (patch: Partial<JournalState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
};

export const subscribeJournal = (l: () => void) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
};
export const getJournalState = () => state;
export const useJournal = () => useSyncExternalStore(subscribeJournal, getJournalState);

const errText = (e: unknown) => (e instanceof Error ? e.message.replace(/^API \d+:\s*/, "") : "gagal");

let fetched = false;

/** Load notes once per session (call from TradingJournal on mount). */
export async function loadJournal(): Promise<void> {
    if (fetched) return;
    fetched = true;
    emit({ loading: true, error: null });
    try {
        const dto = await api.getJournal();
        emit({ notes: dto.notes, loading: false });
    } catch (e) {
        emit({ loading: false, error: errText(e) });
        fetched = false; // allow retry on next mount
    }
}

/** Save (upsert) one note. Optimistically updates local state; rolls back on error. */
export async function saveNote(note: Partial<JournalNote> & { id: string }): Promise<void> {
    const prev = state.notes;
    // Optimistic update
    const optimistic: JournalNote = {
        ...(prev[note.id] ?? { notes: "", updatedAt: 0 }),
        ...note,
        updatedAt: Date.now(),
    };
    emit({ saving: true, saveError: null, notes: { ...prev, [note.id]: optimistic } });
    try {
        const dto = await api.setJournalNote(note);
        emit({ notes: dto.notes, saving: false });
    } catch (e) {
        emit({ notes: prev, saving: false, saveError: errText(e) });
    }
}

/** Delete one note by id. */
export async function deleteNote(id: string): Promise<void> {
    const prev = state.notes;
    // Optimistic update
    const next = { ...prev };
    delete next[id];
    emit({ saving: true, saveError: null, notes: next });
    try {
        const dto = await api.deleteJournalNote(id);
        emit({ notes: dto.notes, saving: false });
    } catch (e) {
        emit({ notes: prev, saving: false, saveError: errText(e) });
    }
}
