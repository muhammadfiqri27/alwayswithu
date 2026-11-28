import { useEffect, useState } from "react";
import { TOPICS } from "../config/AppConfig";
import {
    connectStomp,
    onStatusChange,
    subscribe,
    type ConnectionStatus,
} from "../services/stompClient";
import type { CvdDto } from "../services/types";

/**
 * Cumulative Volume Delta from the backend STOMP `/topic/cvd`. The CVD is now
 * computed server-side (see OkxPublicWsClient), so the frontend just renders it.
 * The `exchange` argument is kept for API compatibility.
 */
export function useCryptoCVD(_exchange?: string) {
    const [cvd, setCvd] = useState(0);
    const [status, setStatus] = useState("Connecting...");

    useEffect(() => {
        connectStomp();

        const offStatus = onStatusChange((s: ConnectionStatus) => {
            setStatus(
                s === "CONNECTED" ? "Connected" : s === "CONNECTING" ? "Connecting..." : "Disconnected"
            );
        });

        const offCvd = subscribe(TOPICS.cvd, (payload) => {
            const c = payload as CvdDto;
            if (typeof c?.cvd === "number") setCvd(c.cvd);
        });

        return () => {
            offCvd();
            offStatus();
        };
    }, []);

    return { cvd, status };
}
