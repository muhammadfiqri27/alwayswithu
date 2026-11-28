import { configureStore } from '@reduxjs/toolkit';
import wsReducer from './slices/WebSocketSlice';
import goalReducer from './slices/GoalSlice';
import walletReducer from './slices/WalletSlice';
import pairFilterReducer from './slices/PairFilterSlice';

export const store = configureStore({
    reducer: {
        ws: wsReducer,
        goal: goalReducer,
        wallet: walletReducer,
        pairFilter: pairFilterReducer,
    }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
