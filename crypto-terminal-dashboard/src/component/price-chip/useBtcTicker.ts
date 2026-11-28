import { useEffect, useState } from "react";
import { APP_CONFIG, TOPICS } from "../../config/AppConfig";
import { api } from "../../services/apiClient";
import { connectStomp, getConnectionStatus, onStatusChange, subscribe, type ConnectionStatus } from "../../services/stompClient";
import type { TickerDto } from "../../services/types";

/**
 * Raw live ticker for the navbar chip. Seeds from REST once (so the chip isn't
 * empty until the first WS tick) and then follows the shared STOMP ticker
 * topic — independent of which page is open.
 */
export function useBtcTicker(instId: string = APP_CONFIG.defaultInstId) {
    const [ticker, setTicker] = useState<TickerDto | null>(null);
    const [status, setStatus] = useState<ConnectionStatus>(() => getConnectionStatus());

    useEffect(() => {
        let alive = true;
        connectStomp();
        api.getTicker(instId)
            .then((t) => { if (alive) setTicker((cur) => cur ?? t); })
            .catch(() => { /* the WS tick will fill it in */ });
        const offStatus = onStatusChange(setStatus);
        const offTicker = subscribe(TOPICS.ticker, (payload) => {
            const t = payload as TickerDto;
            if (t?.last && (!t.instId || t.instId === instId)) setTicker(t);
        });
        return () => {
            alive = false;
            offTicker();
            offStatus();
        };
    }, [instId]);

    return { ticker, connected: status === "CONNECTED" };
}
