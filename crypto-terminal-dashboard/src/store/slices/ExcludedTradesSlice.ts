import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { journalApi } from "../../services/journalApi";
import { getWalletIndex } from "../../services/walletState";

/**
 * "Abaikan trade ini": OKX trades ("posId:cTime") the user chose to ignore.
 * Stored by the backend (journal_trade.excluded); the Terminal hides them
 * from Trading History / Portfolio stats / PnL calendar / Trading Journey.
 * Tagged with the wallet they belong to, so a stale list from another wallet
 * is never applied after a switch.
 */
interface ExcludedState {
    walletIndex: number | null;
    ids: string[];
    error: string | null;
}

const initialState: ExcludedState = { walletIndex: null, ids: [], error: null };

export const fetchExcludedTrades = createAsyncThunk(
    "excluded/fetch",
    async (_: void, { rejectWithValue }) => {
        const walletIndex = getWalletIndex();
        try {
            return { walletIndex, ids: await journalApi.getExcludedOkxIds(walletIndex) };
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal memuat daftar trade yang diabaikan");
        }
    }
);

const excludedSlice = createSlice({
    name: "excluded",
    initialState,
    reducers: {
        setExcludedIds: (state, action: PayloadAction<{ walletIndex: number; ids: string[] }>) => {
            state.walletIndex = action.payload.walletIndex;
            state.ids = action.payload.ids;
            state.error = null;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchExcludedTrades.fulfilled, (state, action) => {
                state.walletIndex = action.payload.walletIndex;
                state.ids = action.payload.ids;
                state.error = null;
            })
            .addCase(fetchExcludedTrades.rejected, (state, action) => {
                state.error = (action.payload as string) ?? "Gagal memuat daftar trade yang diabaikan";
            });
    },
});

export const { setExcludedIds } = excludedSlice.actions;
export default excludedSlice.reducer;
