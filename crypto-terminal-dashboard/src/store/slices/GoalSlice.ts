import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

const STORAGE_KEY = "goalTracker";

export interface GoalState {
    startCapital: number;
    targetCapital: number;
}

const DEFAULT_STATE: GoalState = {
    startCapital: 50,
    targetCapital: 5000,
};

function isValidGoal(startCapital: number, targetCapital: number): boolean {
    return (
        Number.isFinite(startCapital) &&
        Number.isFinite(targetCapital) &&
        startCapital >= 0 &&
        targetCapital > startCapital
    );
}

function loadInitialState(): GoalState {
    if (typeof window === "undefined") return DEFAULT_STATE;
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return DEFAULT_STATE;
        const parsed = JSON.parse(raw);
        const startCapital = Number(parsed?.startCapital);
        const targetCapital = Number(parsed?.targetCapital);
        if (!isValidGoal(startCapital, targetCapital)) return DEFAULT_STATE;
        return { startCapital, targetCapital };
    } catch {
        // Corrupt/unavailable localStorage (private mode, manual edit, quota) — fall back to defaults.
        return DEFAULT_STATE;
    }
}

function persist(state: GoalState) {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Storage write failed (quota/private mode) — state still works in-memory for this session.
    }
}

const goalSlice = createSlice({
    name: "goal",
    initialState: loadInitialState(),
    reducers: {
        // Rejects an invalid range (negative start, target <= start) rather than
        // silently clamping it, so a bad input never corrupts the saved goal.
        setGoal: (state, action: PayloadAction<{ startCapital: number; targetCapital: number }>) => {
            const { startCapital, targetCapital } = action.payload;
            if (!isValidGoal(startCapital, targetCapital)) return;
            state.startCapital = startCapital;
            state.targetCapital = targetCapital;
            persist(state);
        },
    },
});

export const { setGoal } = goalSlice.actions;
export default goalSlice.reducer;
