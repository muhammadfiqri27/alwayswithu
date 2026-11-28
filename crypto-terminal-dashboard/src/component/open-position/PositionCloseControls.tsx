import { useState } from "react";
import { useDispatch } from "react-redux";
import type { AppDispatch } from "../../store";
import { fetchActivePosition } from "../../store/slices/WebSocketSlice";
import { newClientOrderId, tradingApi, TradingApiError } from "../../services/tradingApi";
import type { MarginMode, OrderSide } from "../../services/tradingTypes";

interface Props {
    instId: string;
    side: OrderSide;
    marginMode: MarginMode;
}

const PERCENTS = [25, 50, 100] as const;

/**
 * Close 25/50/100% of a position at market, with an explicit confirm step.
 * The clientOrderId is fixed when the confirm step opens, so a double click
 * on "Ya, tutup" can't close twice.
 */
function PositionCloseControls({ instId, side, marginMode }: Props) {
    const dispatch = useDispatch<AppDispatch>();
    const [pending, setPending] = useState<{ percent: number; clientOrderId: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ kind: "ok" | "err" | "warn"; text: string } | null>(null);

    const confirm = async () => {
        if (!pending) return;
        setBusy(true);
        setMessage(null);
        try {
            const r = await tradingApi.closePosition({ instId, positionSide: side, marginMode, ...pending });
            setMessage({
                kind: r.status === "ACCEPTED" ? "ok" : r.status === "UNKNOWN" ? "warn" : "err",
                text: r.status === "ACCEPTED" ? `Close ${pending.percent}% terkirim` : (r.message ?? r.status),
            });
        } catch (err) {
            setMessage({ kind: "err", text: err instanceof TradingApiError ? err.message : "Gagal menutup posisi" });
        } finally {
            setBusy(false);
            setPending(null);
            dispatch(fetchActivePosition());
        }
    };

    return (
        <div className="pos-close">
            {pending ? (
                <div className="pos-close-confirm">
                    <span>Tutup {pending.percent}% {side} di harga market?</span>
                    <button type="button" className="pc-btn danger" onClick={confirm} disabled={busy}>
                        {busy ? "…" : "Ya, tutup"}
                    </button>
                    <button type="button" className="pc-btn" onClick={() => setPending(null)} disabled={busy}>Batal</button>
                </div>
            ) : (
                <div className="pos-close-row">
                    <span className="pos-close-label">Close</span>
                    {PERCENTS.map((p) => (
                        <button key={p} type="button" className="pc-btn"
                                onClick={() => { setMessage(null); setPending({ percent: p, clientOrderId: newClientOrderId() }); }}>
                            {p}%
                        </button>
                    ))}
                </div>
            )}
            {message && <div className={`pos-close-msg ${message.kind}`} role="status">{message.text}</div>}
        </div>
    );
}

export default PositionCloseControls;
