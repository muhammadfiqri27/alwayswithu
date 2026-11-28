import type { AppDispatch } from "../store";
import { wsActions } from "../store/slices/WebSocketSlice";
import { TOPICS, walletTopics } from "../config/AppConfig";
import { getWalletIndex } from "./walletState";
import { connectStomp, getConnectionStatus, onStatusChange, subscribe } from "./stompClient";
import type {
    AlertDto,
    BalanceDto,
    CvdDto,
    OrderDto,
    PortfolioSummaryDto,
    PositionDto,
    TickerDto,
} from "./types";

/** Stand-in for an empty Trading account (OKX returns no rows when every balance is 0). */
const EMPTY_TRADING_BALANCE: BalanceDto = {
    ccy: "USDT", eq: "0", eqUsd: "0", availBal: "0", frozenBal: "0", imr: "0", upl: "0",
};

/**
 * Starts the realtime layer (Worker polling + OKX public WebSocket, see stompClient.ts) and maps
 * incoming topic messages onto Redux actions.
 *
 * Backwards-compatible name: components still call startOKXPrivateStream(dispatch),
 * but there is no longer any OKX credential or signing in the browser.
 */

let unsubscribers: Array<() => void> = [];
let stopStatus: (() => void) | null = null;

function formatPrice(last?: string, changePercent?: string): { price: string; change: string } {
    if (!last) return { price: "Loading...", change: "0.00%" };
    const num = parseFloat(last);
    const price = Number.isFinite(num)
        ? num.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 })
        : last;
    let change = "0.00%";
    if (changePercent != null && changePercent !== "") {
        const p = parseFloat(changePercent);
        const sign = Number.isFinite(p) && p >= 0 ? "+" : "";
        change = `${sign}${changePercent}%`;
    }
    return { price, change };
}

export const startOKXPrivateStream = (dispatch: AppDispatch): void => {
    if (unsubscribers.length > 0) return; // already streaming

    stopStatus = onStatusChange((s) => dispatch(wsActions.setStatus(s)));
    connectStomp();
    // The socket is shared and survives wallet switches: when it is already
    // connected no status event fires again, so publish the real state now
    // (otherwise the badge stays on CONNECTING forever after a switch).
    dispatch(wsActions.setStatus(getConnectionStatus()));

    // Account data for the currently selected wallet only; market data is global.
    const wt = walletTopics(getWalletIndex());
    unsubscribers = [
        subscribe(wt.positions, (p) =>
            dispatch(wsActions.updatePositions((p as PositionDto[]) ?? []))
        ),
        subscribe(wt.orders, (p) =>
            dispatch(wsActions.setActiveOrders((p as OrderDto[]) ?? []))
        ),
        subscribe(wt.balance, (p) => {
            const balances = (p as BalanceDto[]) ?? [];
            dispatch(wsActions.updateBalances(balances));
            // OKX omits currencies with zero balance, so an empty Trading account
            // arrives as []. That is a real answer ("$0"), not "no data yet" —
            // without this the overview would wait on CONNECTING forever.
            const usdt = balances.find((b) => b.ccy === "USDT") ?? balances[0] ?? EMPTY_TRADING_BALANCE;
            dispatch(wsActions.updatePortfolioBalance(usdt));
        }),
        subscribe(wt.portfolio, (p) =>
            dispatch(wsActions.updatePortfolioSummary(p as PortfolioSummaryDto))
        ),
        subscribe(TOPICS.ticker, (p) => {
            const t = p as TickerDto;
            dispatch(wsActions.updateBtcTicker(formatPrice(t.last, t.changePercent)));
        }),
        subscribe(TOPICS.cvd, (p) => dispatch(wsActions.updateCvd(p as CvdDto))),
        subscribe(wt.alerts, (p) => dispatch(wsActions.receiveAlert(p as AlertDto))),
    ];
};

export const stopOKXPrivateStream = (): void => {
    unsubscribers.forEach((u) => u());
    unsubscribers = [];
    if (stopStatus) {
        stopStatus();
        stopStatus = null;
    }
    // The shared socket is kept alive for hooks (ticker/CVD). Only our topic
    // handlers are removed here.
};
