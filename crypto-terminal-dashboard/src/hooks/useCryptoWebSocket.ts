import { useEffect, useState } from "react";
import { TOPICS } from "../config/AppConfig";
import {
    connectStomp,
    onStatusChange,
    subscribe,
    type ConnectionStatus,
} from "../services/stompClient";
import type { TickerDto } from "../services/types";

/**
 * Live BTC price via the backend STOMP `/topic/ticker` (proxied from OKX by
 * porto-tracker). The `exchange` argument is retained for API compatibility but
 * the backend now decides the upstream source.
 */
export function useCryptoWebSocket(_exchange?: string) {
    const [price, setPrice] = useState("Loading...");
    const [status, setStatus] = useState("Connecting...");

    useEffect(() => {
        connectStomp();

        const offStatus = onStatusChange((s: ConnectionStatus) => {
            setStatus(
                s === "CONNECTED" ? "Connected" : s === "CONNECTING" ? "Connecting..." : "Disconnected"
            );
        });

        const offTicker = subscribe(TOPICS.ticker, (payload) => {
            const t = payload as TickerDto;
            if (!t?.last) return;
            const current = parseFloat(t.last);
            const formatted = Number.isFinite(current)
                ? current.toLocaleString("en-US", {
                      style: "currency",
                      currency: "USD",
                      minimumFractionDigits: 2,
                  })
                : t.last;
            if (t.changePercent != null && t.changePercent !== "") {
                const p = parseFloat(t.changePercent);
                const sign = Number.isFinite(p) && p >= 0 ? "+" : "";
                setPrice(`${formatted} (${sign}${t.changePercent}%)`);
            } else {
                setPrice(formatted);
            }
        });

        return () => {
            offTicker();
            offStatus();
        };
    }, []);

    return { price, status };
}
