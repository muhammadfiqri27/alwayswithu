import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import { api } from "../../services/apiClient";
import type {
    BalanceDto,
    FundingBalanceDto,
    OrderDto,
    PortfolioSummaryDto,
    PositionDto,
} from "../../services/types";

/**
 * All data comes from the Cloudflare Worker API (src/api in the bot repo), which reads OKX with a
 * read-only key:
 *  - initial/historical snapshots via REST (thunks below)
 *  - live updates via polling + the OKX public WS ticker (see services/OkxWsServices + liveClient)
 *
 * No API keys or request signing exist in the browser, and nothing here writes to the exchange.
 */

// ---- async thunks (REST) ----------------------------------------------------

const wi = (v: number | void): number | undefined => (typeof v === "number" ? v : undefined);

export const fetchActiveOrders = createAsyncThunk(
    "ws/fetchActiveOrders",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.getActiveOrders(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil Active Orders");
        }
    }
);

export const fetchActivePosition = createAsyncThunk(
    "ws/fetchActivePosition",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.getOpenPositions(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil posisi");
        }
    }
);

export const fetchClosePosition = createAsyncThunk(
    "ws/fetchClosePosition",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.getPositionHistory(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil riwayat posisi");
        }
    }
);

export const fetchFundingBalances = createAsyncThunk(
    "ws/fetchFundingBalances",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.getFundingBalances(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil saldo funding");
        }
    }
);

// ---- state ------------------------------------------------------------------

interface WsState {
    btcPrice: string;
    btcChange: string;
    isConnected: boolean;
    status: string;
    // Component-facing collections stay loosely typed: OKX payloads carry many
    // instrument-specific fields the UI reads directly. The typed DTOs live on
    // the API/service layer (services/types.ts).
    balanceData: any;
    balances: any[];
    portfolio: PortfolioSummaryDto | null;
    activeOrders: any[];
    ordersLoading: boolean;
    ordersError: string | null;
    activePositions: any[];
    positionsLoading: boolean;
    positionsError: string | null;
    closedPositionsHistory: any[];
    closedHistoryLoading: boolean;
    closedHistoryError: string | null;
    fundingBalances: FundingBalanceDto[];
    fundingBalancesLoading: boolean;
    fundingBalancesError: string | null;
}

const initialState: WsState = {
    btcPrice: "$0.00",
    btcChange: "0.00%",
    isConnected: false,
    status: "CONNECTING",
    balanceData: null,
    balances: [],
    portfolio: null,
    activeOrders: [],
    ordersLoading: false,
    ordersError: null,
    activePositions: [],
    positionsLoading: false,
    positionsError: null,
    closedPositionsHistory: [],
    closedHistoryLoading: false,
    closedHistoryError: null,
    fundingBalances: [],
    fundingBalancesLoading: false,
    fundingBalancesError: null,
};

const webSocketSlice = createSlice({
    name: "ws",
    initialState,
    reducers: {
        /**
         * Wallet switched: drop every account-specific collection so the
         * previous sub-account's positions/orders never flash on screen.
         * Market data (BTC ticker) and connection status are kept.
         */
        resetWalletData: (state) => ({
            ...initialState,
            btcPrice: state.btcPrice,
            btcChange: state.btcChange,
            status: state.status,
            isConnected: state.isConnected,
        }),
        setStatus: (state, action: PayloadAction<string>) => {
            state.status = action.payload;
            state.isConnected = action.payload === "CONNECTED" || action.payload === "LIVE";
        },
        updateBtcTicker: (state, action: PayloadAction<{ price: string; change: string }>) => {
            state.btcPrice = action.payload.price;
            state.btcChange = action.payload.change;
        },
        updatePortfolioBalance: (state, action: PayloadAction<BalanceDto>) => {
            state.balanceData = action.payload;
        },
        updateBalances: (state, action: PayloadAction<BalanceDto[]>) => {
            state.balances = Array.isArray(action.payload) ? action.payload : [];
        },
        updatePortfolioSummary: (state, action: PayloadAction<PortfolioSummaryDto>) => {
            state.portfolio = action.payload;
        },
        /** Full snapshot of active orders (from /topic/orders or REST). */
        setActiveOrders: (state, action: PayloadAction<OrderDto[]>) => {
            state.activeOrders = Array.isArray(action.payload)
                ? action.payload.filter(
                      (item, index, self) => index === self.findIndex((t) => t?.ordId === item?.ordId)
                  )
                : [];
        },
        updatePositions: (state, action: PayloadAction<PositionDto[]>) => {
            state.activePositions = Array.isArray(action.payload) ? action.payload : [];
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchActiveOrders.pending, (state) => {
                state.ordersLoading = true;
                state.ordersError = null;
            })
            .addCase(fetchActiveOrders.fulfilled, (state, action: PayloadAction<OrderDto[]>) => {
                state.ordersLoading = false;
                state.activeOrders = Array.isArray(action.payload)
                    ? action.payload.filter(
                          (item, index, self) => index === self.findIndex((t) => t?.ordId === item?.ordId)
                      )
                    : [];
            })
            .addCase(fetchActiveOrders.rejected, (state, action) => {
                state.ordersLoading = false;
                state.ordersError = action.payload as string;
                if (!Array.isArray(state.activeOrders)) state.activeOrders = [];
            })
            .addCase(fetchActivePosition.pending, (state) => {
                state.positionsLoading = true;
                state.positionsError = null;
            })
            .addCase(fetchActivePosition.fulfilled, (state, action: PayloadAction<PositionDto[]>) => {
                state.positionsLoading = false;
                state.activePositions = Array.isArray(action.payload) ? action.payload : [];
            })
            .addCase(fetchActivePosition.rejected, (state, action) => {
                state.positionsLoading = false;
                state.positionsError = action.payload as string;
            })
            .addCase(fetchClosePosition.pending, (state) => {
                state.closedHistoryLoading = true;
                state.closedHistoryError = null;
            })
            .addCase(fetchClosePosition.fulfilled, (state, action: PayloadAction<PositionDto[]>) => {
                state.closedHistoryLoading = false;
                state.closedPositionsHistory = Array.isArray(action.payload) ? action.payload : [];
            })
            .addCase(fetchClosePosition.rejected, (state, action) => {
                state.closedHistoryLoading = false;
                state.closedHistoryError = action.payload as string;
            })
            .addCase(fetchFundingBalances.pending, (state) => {
                state.fundingBalancesLoading = true;
                state.fundingBalancesError = null;
            })
            .addCase(fetchFundingBalances.fulfilled, (state, action: PayloadAction<FundingBalanceDto[]>) => {
                state.fundingBalancesLoading = false;
                state.fundingBalances = Array.isArray(action.payload) ? action.payload : [];
            })
            .addCase(fetchFundingBalances.rejected, (state, action) => {
                state.fundingBalancesLoading = false;
                state.fundingBalancesError = action.payload as string;
            });
    },
});

export const wsActions = webSocketSlice.actions;
export default webSocketSlice.reducer;
