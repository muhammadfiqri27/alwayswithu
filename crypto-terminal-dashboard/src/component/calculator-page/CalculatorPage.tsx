import { useEffect } from "react";
import { useDispatch } from "react-redux";
import type { AppDispatch } from "../../store";
import Navbar from "../navbar/NavBar";
import PositionCalculator from "../position-calculator/PositionCalculator";
import { useCalculator } from "../position-calculator/useCalculator";
import OpenPosition from "../open-position/OpenPosition";
import ActiveOrders from "../active-orders/ActiveOrders";
import AccountRiskSummary from "../account-risk/AccountRiskSummary";
import PlanChart from "./PlanChart";
import { startOKXPrivateStream, stopOKXPrivateStream } from "../../services/OkxWsServices";
import { fetchActiveOrders, fetchActivePosition } from "../../store/slices/WebSocketSlice";
import "../../style/MyPortfolio.scss";
import "../../style/CalculatorPage.scss";

/**
 * Calculator tab (#/calc): position calculator next to a chart of the planned entry / SL / TP,
 * with the wallet's open positions, pending orders and account risk underneath for context.
 * Everything is read from OKX through the Worker; the page never places or changes an order.
 */
function CalculatorPage() {
    const dispatch = useDispatch<AppDispatch>();

    // Same bootstrap as the Terminal: positions/orders + live updates (equity for "Saldo live").
    useEffect(() => {
        dispatch(fetchActiveOrders());
        dispatch(fetchActivePosition());
        startOKXPrivateStream(dispatch);
        return () => stopOKXPrivateStream();
    }, [dispatch]);

    const calc = useCalculator();
    const { plan } = calc;

    return (
        <>
            <Navbar />
            <div className="calc-page">
                <aside className="cp-col cp-left" aria-label="Kalkulator">
                    <PositionCalculator model={calc} />
                </aside>

                <main className="cp-col cp-main">
                    <PlanChart
                        instId={plan.instId}
                        side={plan.side}
                        entry={plan.entry}
                        stopLoss={plan.stopLoss}
                        takeProfit={plan.takeProfit}
                    />
                    <div className="cp-grid">
                        <OpenPosition />
                        <ActiveOrders />
                    </div>
                    <AccountRiskSummary />
                </main>
            </div>
        </>
    );
}

export default CalculatorPage;
