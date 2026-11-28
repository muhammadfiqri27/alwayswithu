import { configureStore } from '@reduxjs/toolkit';
import wsReducer from './slices/WebSocketSlice';
import goalReducer from './slices/GoalSlice';
import walletReducer from './slices/WalletSlice';
import pairFilterReducer from './slices/PairFilterSlice';
import excludedReducer from './slices/ExcludedTradesSlice';

export const store = configureStore({
    reducer: {
        ws: wsReducer,
        goal: goalReducer,
        wallet: walletReducer,
        pairFilter: pairFilterReducer,
        excluded: excludedReducer
    }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
