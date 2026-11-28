import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import { api } from "../../services/apiClient";
import type {
    AlertDto,
    BalanceDto,
    CvdDto,
    FundingBalanceDto,
    OrderDto,
    PnlSnapshotDto,
    PortfolioSummaryDto,
    PositionDto,
} from "../../services/types";

/**
 * All data comes from the Cloudflare Worker API (src/api in the bot repo):
 *  - initial/historical snapshots via REST (thunks below)
 *  - realtime updates via polling + OKX public WS (see services/OkxWsServices + stompClient)
 *
 * No API keys or request signing exist in the browser anymore.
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

export const fetchOrderHistory = createAsyncThunk(
    "ws/fetchOrderHistory",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.getOrderHistory(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil History");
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

export const fetchAlerts = createAsyncThunk(
    "ws/fetchAlerts",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.getAlerts(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil notifikasi");
        }
    }
);

export const markAlertRead = createAsyncThunk(
    "ws/markAlertRead",
    async (id: number, { rejectWithValue }) => {
        try {
            return await api.markAlertRead(id);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal menandai notifikasi");
        }
    }
);

export const markAllAlertsRead = createAsyncThunk(
    "ws/markAllAlertsRead",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            await api.markAllAlertsRead(wi(walletIndex));
            return true;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal menandai semua notifikasi");
        }
    }
);

export const sendTestAlert = createAsyncThunk(
    "ws/sendTestAlert",
    async (walletIndex: number | void, { rejectWithValue }) => {
        try {
            return await api.sendTestAlert(wi(walletIndex));
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengirim test notifikasi");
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

export const fetchPnlHistory = createAsyncThunk(
    "ws/fetchPnlHistory",
    async (hours: number | void, { rejectWithValue }) => {
        try {
            return await api.getPnlHistory(typeof hours === "number" ? hours : undefined);
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message : "Gagal mengambil histori equity");
        }
    }
);

/** Cancels one order on OKX. The backend returns 409 + OKX's reason when OKX refuses. */
export const cancelOrder = createAsyncThunk(
    "ws/cancelOrder",
    async ({ ordId, instId }: { ordId: string; instId: string }, { rejectWithValue }) => {
        try {
            await api.cancelOrder(ordId, instId);
            return ordId;
        } catch (e: unknown) {
            return rejectWithValue(e instanceof Error ? e.message.replace(/^API \d+:\s*/, "") : "Gagal membatalkan order");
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
    cvd: number;
    lastOrderUpdate: any;
    activeOrders: any[];
    ordersLoading: boolean;
    ordersError: string | null;
    tradeHistory: any[];
    historyLoading: boolean;
    historyError: string | null;
    activePositions: any[];
    positionsLoading: boolean;
    positionsError: string | null;
    closedPositionsHistory: any[];
    closedHistoryLoading: boolean;
    closedHistoryError: string | null;
    alerts: AlertDto[];
    alertsLoading: boolean;
    alertsError: string | null;
    fundingBalances: FundingBalanceDto[];
    fundingBalancesLoading: boolean;
    fundingBalancesError: string | null;
    pnlHistory: PnlSnapshotDto[];
    pnlHistoryLoading: boolean;
    pnlHistoryError: string | null;
}

const initialState: WsState = {
    btcPrice: "$0.00",
    btcChange: "0.00%",
    isConnected: false,
    status: "CONNECTING",
    balanceData: null,
    balances: [],
    portfolio: null,
    cvd: 0,
    lastOrderUpdate: null,
    activeOrders: [],
    ordersLoading: false,
    ordersError: null,
    tradeHistory: [],
    historyLoading: false,
    historyError: null,
    activePositions: [],
    positionsLoading: false,
    positionsError: null,
    closedPositionsHistory: [],
    closedHistoryLoading: false,
    closedHistoryError: null,
    alerts: [],
    alertsLoading: false,
    alertsError: null,
    fundingBalances: [],
    fundingBalancesLoading: false,
    fundingBalancesError: null,
    pnlHistory: [],
    pnlHistoryLoading: false,
    pnlHistoryError: null,
};

const webSocketSlice = createSlice({
    name: "ws",
    initialState,
    reducers: {
        /**
         * Wallet switched: drop every account-specific collection so the
         * previous sub-account's positions/orders never flash on screen.
         * Market data (BTC ticker, CVD) and connection status are kept.
         */
        resetWalletData: (state) => ({
            ...initialState,
            btcPrice: state.btcPrice,
            btcChange: state.btcChange,
            cvd: state.cvd,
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
        updateCvd: (state, action: PayloadAction<CvdDto>) => {
            state.cvd = action.payload?.cvd ?? state.cvd;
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
        /** Single-order delta (kept for compatibility with incremental updates). */
        updateOrderStats: (state, action: PayloadAction<OrderDto>) => {
            const incoming = action.payload;
            state.lastOrderUpdate = incoming;
            if (!incoming || typeof incoming !== "object" || !incoming.ordId) return;
            if (!Array.isArray(state.activeOrders)) state.activeOrders = [];

            const idx = state.activeOrders.findIndex((o) => o && o.ordId === incoming.ordId);
            const orderState = incoming.state;

            if (orderState === "live" || orderState === "partially_filled") {
                if (idx > -1) {
                    state.activeOrders[idx] = { ...state.activeOrders[idx], ...incoming };
                } else {
                    state.activeOrders.unshift(incoming);
                }
            } else if (["filled", "canceled", "cancelled"].includes(orderState ?? "")) {
                if (idx > -1) {
                    state.activeOrders = state.activeOrders.filter((o) => o && o.ordId !== incoming.ordId);
                }
            }
        },
        updatePositions: (state, action: PayloadAction<PositionDto[]>) => {
            state.activePositions = Array.isArray(action.payload) ? action.payload : [];
        },
        /** New alert pushed live over STOMP (/topic/alerts) — prepend, deduped by id (same alert also arrives as the `sendTestAlert` thunk's own response). */
        receiveAlert: (state, action: PayloadAction<AlertDto>) => {
            const incoming = action.payload;
            if (!incoming || incoming.id == null) return;
            if (state.alerts.some((a) => a.id === incoming.id)) return;
            state.alerts.unshift(incoming);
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
            .addCase(fetchOrderHistory.pending, (state) => {
                state.historyLoading = true;
                state.historyError = null;
            })
            .addCase(fetchOrderHistory.fulfilled, (state, action: PayloadAction<OrderDto[]>) => {
                state.historyLoading = false;
                state.tradeHistory = Array.isArray(action.payload) ? action.payload : [];
            })
            .addCase(fetchOrderHistory.rejected, (state, action) => {
                state.historyLoading = false;
                state.historyError = action.payload as string;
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
            .addCase(cancelOrder.fulfilled, (state, action) => {
                state.activeOrders = state.activeOrders.filter((o) => o.ordId !== action.payload);
            })
            .addCase(fetchAlerts.pending, (state) => {
                state.alertsLoading = true;
                state.alertsError = null;
            })
            .addCase(fetchAlerts.fulfilled, (state, action: PayloadAction<AlertDto[]>) => {
                state.alertsLoading = false;
                state.alerts = Array.isArray(action.payload) ? action.payload : [];
            })
            .addCase(fetchAlerts.rejected, (state, action) => {
                state.alertsLoading = false;
                state.alertsError = action.payload as string;
            })
            .addCase(markAlertRead.fulfilled, (state, action: PayloadAction<AlertDto>) => {
                const idx = state.alerts.findIndex((a) => a.id === action.payload.id);
                if (idx > -1) state.alerts[idx] = action.payload;
            })
            .addCase(markAllAlertsRead.fulfilled, (state) => {
                const now = new Date().toISOString();
                state.alerts = state.alerts.map((a) => (a.readAt ? a : { ...a, readAt: now }));
            })
            .addCase(sendTestAlert.fulfilled, (state, action: PayloadAction<AlertDto>) => {
                const incoming = action.payload;
                if (!incoming || incoming.id == null) return;
                if (state.alerts.some((a) => a.id === incoming.id)) return;
                state.alerts.unshift(incoming);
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
            })
            .addCase(fetchPnlHistory.pending, (state) => {
                state.pnlHistoryLoading = true;
                state.pnlHistoryError = null;
            })
            .addCase(fetchPnlHistory.fulfilled, (state, action: PayloadAction<PnlSnapshotDto[]>) => {
                state.pnlHistoryLoading = false;
                state.pnlHistory = Array.isArray(action.payload) ? action.payload : [];
            })
            .addCase(fetchPnlHistory.rejected, (state, action) => {
                state.pnlHistoryLoading = false;
                state.pnlHistoryError = action.payload as string;
            });
    },
});

export const wsActions = webSocketSlice.actions;
export default webSocketSlice.reducer;
