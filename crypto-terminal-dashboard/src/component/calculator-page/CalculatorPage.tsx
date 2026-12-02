import { useEffect } from "react";
import { useDispatch } from "react-redux";
import type { AppDispatch } from "../../store";
import Navbar from "../navbar/NavBar";
import PositionCalculator from "../position-calculator/PositionCalculator";
import AtrTool from "../atr-tool/AtrTool";
import { useCalculator } from "../position-calculator/useCalculator";
import { startOKXPrivateStream, stopOKXPrivateStream } from "../../services/OkxWsServices";
import { fetchActiveOrders, fetchActivePosition, fetchClosePosition } from "../../store/slices/WebSocketSlice";
import "../../style/MyPortfolio.scss";
import "../../style/CalculatorPage.scss";

/**
 * Calculator tab (#/calc): the position calculator and, beside it, a small ATR helper that follows the
 * calculator's pair. Open positions, orders, account risk and the Trading Journal live on the Terminal tab. Everything is read from OKX through the Worker; the page
 * never places or changes an order.
 */
function CalculatorPage() {
    const dispatch = useDispatch<AppDispatch>();

    // Same bootstrap as the Terminal: live updates (equity for "Saldo live") and the wallet's
    // positions/orders/history, which the calculator uses to suggest the pairs you actually trade.
    useEffect(() => {
        dispatch(fetchActiveOrders());
        dispatch(fetchActivePosition());
        void dispatch(fetchClosePosition());
        startOKXPrivateStream(dispatch);
        return () => stopOKXPrivateStream();
    }, [dispatch]);

    const calc = useCalculator();

    return (
        <>
            <Navbar />
            <div className="calc-page">
                <aside className="cp-col cp-left" aria-label="Kalkulator">
                    <PositionCalculator model={calc} />
                </aside>

                <aside className="cp-col cp-right" aria-label="ATR">
                    <AtrTool instId={calc.instId} />
                </aside>

            </div>
        </>
    );
}

export default CalculatorPage;
