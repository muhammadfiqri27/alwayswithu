import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { apiFetch, errorDetail } from "../../services/http";
import { getWalletIndex, setWalletIndex } from "../../services/walletState";

/** One configured OKX wallet / sub-account (no secrets — see backend WalletController). */
export interface WalletInfo {
    index: number;
    label: string;
    simulated: boolean;
}

interface WalletState {
    wallets: WalletInfo[];
    selectedIndex: number;
    loading: boolean;
    error: string | null;
}

export const fetchWallets = createAsyncThunk("wallet/fetchWallets", async (_: void, { rejectWithValue }) => {
    const res = await apiFetch("/api/wallets");
    if (!res.ok) return rejectWithValue(await errorDetail(res));
    return (await res.json()) as WalletInfo[];
});

const initialState: WalletState = {
    wallets: [],
    selectedIndex: getWalletIndex(),
    loading: false,
    error: null,
};

const walletSlice = createSlice({
    name: "wallet",
    initialState,
    reducers: {
        selectWallet: (state, action: PayloadAction<number>) => {
            state.selectedIndex = action.payload;
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchWallets.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchWallets.fulfilled, (state, action) => {
                state.loading = false;
                state.wallets = action.payload;
                // A remembered index that no longer exists (wallet removed) falls back to 0.
                if (!action.payload.some((w) => w.index === state.selectedIndex)) {
                    state.selectedIndex = 0;
                    setWalletIndex(0);
                }
            })
            .addCase(fetchWallets.rejected, (state, action) => {
                state.loading = false;
                state.error = (action.payload as string) ?? "Gagal memuat daftar wallet";
            });
    },
});

export const { selectWallet } = walletSlice.actions;
export default walletSlice.reducer;
