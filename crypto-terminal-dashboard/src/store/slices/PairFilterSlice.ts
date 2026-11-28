import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { toPair } from "../../utils/pair";

/**
 * Global pair filter set from the navbar search. Open positions, active
 * orders, trading history and the Journal page read it; the order panel
 * switches to it when the pair is tradable. Kept out of WebSocketSlice so a
 * wallet switch (which resets account data) keeps the filter.
 */
interface PairFilterState {
    /** Canonical "BASE-QUOTE" (e.g. "BTC-USDT"), or null = no filter. */
    pair: string | null;
}

const initialState: PairFilterState = { pair: null };

const pairFilterSlice = createSlice({
    name: "pairFilter",
    initialState,
    reducers: {
        setPairFilter: (state, action: PayloadAction<string | null>) => {
            state.pair = toPair(action.payload);
        },
        clearPairFilter: (state) => {
            state.pair = null;
        },
    },
});

export const { setPairFilter, clearPairFilter } = pairFilterSlice.actions;
export default pairFilterSlice.reducer;
