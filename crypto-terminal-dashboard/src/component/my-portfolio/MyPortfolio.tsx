import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import type { AppDispatch } from '../../store';
import { startOKXPrivateStream, stopOKXPrivateStream } from '../../services/OkxWsServices';
import PortfolioOverview from '../portfolio-overview/PortfolioOverview';
import Navbar from '../navbar/NavBar';
import "../../style/MyPortfolio.scss";
import TradingHistoryList from "../trading-history/TradingHistoryList"
import OpenPosition from "../open-position/OpenPosition"
import ActiveOrders from "../active-orders/ActiveOrders";
import TriggeredFeed from "../triggered-feed/TriggeredFeed";
import AccountRiskSummary from "../account-risk/AccountRiskSummary";
import MacroCalendar from "../macro-calendar/MacroCalendar";
import { fetchActiveOrders, fetchActivePosition } from "../../store/slices/WebSocketSlice";

// On phones/tablets (≤ 900px) the three columns collapse into one and the
// user flips between them with these tabs. All columns stay mounted (CSS only
// hides the inactive ones) so polling, scroll position and expanded rows
// survive a tab switch. On desktop the tab bar is hidden and all three show.
type Section = "overview" | "positions" | "history";
const SECTIONS: { id: Section; label: string }[] = [
    { id: "overview", label: "Ringkasan" },
    { id: "positions", label: "Posisi" },
    { id: "history", label: "Riwayat" },
];

// Root screen: bootstraps the initial REST fetches + live updates once on
// mount (single source — child components should not re-trigger these).
// Everything on this page is read from OKX through the Worker; nothing here
// writes to the exchange.
function MyPortfolio() {
    const dispatch = useDispatch<AppDispatch>();
    const [section, setSection] = useState<Section>("overview");
    useEffect(() => {
        dispatch(fetchActiveOrders());
        dispatch(fetchActivePosition());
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
            <div className="dashboard" data-section={section}>
                <div className="section-tabs" role="tablist" aria-label="Bagian dashboard">
                    {SECTIONS.map((s) => (
                        <button key={s.id} type="button" role="tab" aria-selected={section === s.id}
                                className={`section-tab ${section === s.id ? "active" : ""}`}
                                onClick={() => setSection(s.id)}>
                            {s.label}
                        </button>
                    ))}
                </div>

                <div className="col col-left">
                    <PortfolioOverview />
                </div>

                <div className="col col-center">
                    <TradingHistoryList />
                </div>

                <div className="col col-right">
                    <a className="card tp-cta" href="#/calc">
                        <span><b>Kalkulator posisi</b><br /><span>Hitung size, SL dan TP sebelum order di OKX</span></span>
                        <span aria-hidden="true">→</span>
                    </a>
                    <AccountRiskSummary />
                    <OpenPosition />
                    <ActiveOrders />
                    <TriggeredFeed />
                    <MacroCalendar />
                </div>
            </div>
        </>
    );
}

export default MyPortfolio;
