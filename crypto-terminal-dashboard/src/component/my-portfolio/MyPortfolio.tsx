import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import type { AppDispatch } from '../../store';
import { startOKXPrivateStream, stopOKXPrivateStream } from '../../services/OkxWsServices';
import PortfolioOverview from '../portfolio-overview/PortfolioOverview';
import Navbar from '../navbar/NavBar';
import "../../style/MyPortfolio.scss";
import "../../style/TradePage.scss";
import TradingHistoryList from "../trading-history/TradingHistoryList"
import OpenPosition from "../open-position/OpenPosition"
import ActiveOrders from "../active-orders/ActiveOrders";
import TriggeredFeed from "../triggered-feed/TriggeredFeed";
import AccountRiskSummary from "../account-risk/AccountRiskSummary";
import MacroCalendar from "../macro-calendar/MacroCalendar";
import { fetchActiveOrders, fetchActivePosition, fetchAlerts, cancelOrder } from "../../store/slices/WebSocketSlice";
import type { Order } from "../../utils/okxMappers";
import { fetchExcludedTrades } from "../../store/slices/ExcludedTradesSlice";

// Root screen: bootstraps the initial REST fetches + private WS stream once
// on mount (single source — child components should not re-trigger these).
function MyPortfolio() {
    const dispatch = useDispatch<AppDispatch>();
    // Rejects with OKX's reason so ActiveOrders can show it (no silent failures).
    const handleCancel = async (order: Order) => {
        await dispatch(cancelOrder({ ordId: String(order.id), instId: order.instId })).unwrap();
        // Wallets without a private WS stream only refresh by polling — pull now.
        void dispatch(fetchActiveOrders());
    };
    useEffect(() => {
        dispatch(fetchActiveOrders());
        dispatch(fetchActivePosition());
        dispatch(fetchAlerts());
        dispatch(fetchExcludedTrades());
        startOKXPrivateStream(dispatch);

        return () => {
            stopOKXPrivateStream();
        };
    }, [dispatch]);

    return (
        <>
            {/* Navbar */}
            <Navbar />

            {/* DASHBOARD BODY */}
            <div className="dashboard">
                <div className="col col-left">
                    <PortfolioOverview />
                </div>

                <div className="col col-center" style={{ overflowY: "auto" }}>
                    <TradingHistoryList />
                </div>

                <div className="col col-right">
                    {/* The order ticket lives in the Trade tab (checklist first). */}
                    <a className="card tp-cta" href="#/trade">
                        <span><b>＋ Order baru</b><br /><span>Checklist + form order ada di tab Trade</span></span>
                        <span aria-hidden="true">→</span>
                    </a>
                    <AccountRiskSummary />
                    <OpenPosition />
                    <ActiveOrders onCancel={handleCancel} />
                    <TriggeredFeed />
                    <MacroCalendar />
                </div>
            </div>
        </>
    );
}

export default MyPortfolio;
