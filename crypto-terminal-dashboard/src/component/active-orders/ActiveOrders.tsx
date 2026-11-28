import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import "../../style/ActiveOrders.scss";
import { useState, useEffect } from "react";
import renderCoinSvg from '../render-coin/RenderCoin';
import { mapOkxOrder, type Order, type OrderType } from "../../utils/okxMappers";
import { matchesPair } from "../../utils/pair";
import PairFilterChip from "../pair-search/PairFilterChip";

interface OrderConfig {
    label: string;
    accentColor: string;
    badgeBg: string;
    badgeColor: string;
    priceColor: string;
}

const ORDER_CONFIG: Record<OrderType, OrderConfig> = {
    limit_long: {
        label: "Limit Long",
        accentColor: "#10b981",
        badgeBg: "rgba(16, 185, 129, 0.12)",
        badgeColor: "#10b981",
        priceColor: "#10b981",
    },
    limit_short: {
        label: "Limit Short",
        accentColor: "#ef4444",
        badgeBg: "rgba(239, 68, 68, 0.12)",
        badgeColor: "#ef4444",
        priceColor: "#ef4444",
    },
    take_profit: {
        label: "Take Profit",
        accentColor: "#3b82f6",
        badgeBg: "rgba(59, 130, 246, 0.12)",
        badgeColor: "#3b82f6",
        priceColor: "#3b82f6",
    },
    stop_loss: {
        label: "Stop Loss",
        accentColor: "#f59e0b",
        badgeBg: "rgba(245, 158, 11, 0.12)",
        badgeColor: "#f59e0b",
        priceColor: "#f59e0b",
    },
};

interface OrderCardProps {
    order: Order;
    onCancel: (order: Order) => void;
    /** Undefined = editing isn't wired up, so the button is hidden. */
    onEdit?: (order: Order) => void;
    cancelling: boolean;
}

function OrderCard({ order, onCancel, onEdit, cancelling }: OrderCardProps) {
    const cfg = ORDER_CONFIG[order.type] || {
        label: "Unknown",
        accentColor: "#64748b",
        badgeBg: "rgba(100, 116, 139, 0.12)",
        badgeColor: "#64748b",
        priceColor: "#64748b",
    };

    const ticker = order.pair.split(" / ")[0];
    return (
        <div className="pos-card">
            <div className="card-header">
                <div className="coin-info">
                    <div className="coin-icon-wrapper">
                        {renderCoinSvg(ticker, 36)}
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div className="pair-name">{order.pair}</div>
                            <span className={`pill ${order.positionSide === "LONG" ? "p-long" : "p-short"}`} style={{ fontSize: '7px' }}>
                                {order.positionSide}
                            </span>
                        </div>

                        <div className="pill-group">
                            <span className="pill" style={{ background: cfg.badgeBg, color: cfg.badgeColor }}>
                                {cfg.label}
                            </span>
                            <span className="pill p-iso">{order.marginMode}</span>
                            {order.leverage && <span className="pill p-lev">{order.leverage}</span>}
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {onEdit && (
                        <button type="button" onClick={() => onEdit(order)} className="nav-btn" style={{ padding: '4px 8px' }}
                                aria-label={`Edit order ${order.pair}`}>✎</button>
                    )}
                    <button type="button" onClick={() => onCancel(order)} className="nav-btn" style={{ padding: '4px 8px' }}
                            disabled={cancelling || !order.instId} aria-label={`Cancel order ${order.pair}`}
                            title={order.instId ? "Cancel order" : "Instrumen order tidak diketahui"}>
                        {cancelling ? "…" : "✕"}
                    </button>
                </div>
            </div>

            <div className="stats-grid">
                <div className="stat-box">
                    <div className="stat-lbl">Trigger</div>
                    <div className="stat-val" style={{ color: cfg.priceColor }}>{order.triggerPrice}</div>
                </div>
                <div className="stat-box">
                    <div className="stat-lbl">Size</div>
                    <div className="stat-val">{order.size}</div>
                </div>
                <div className="stat-box">
                    <div className="stat-lbl">Amount</div>
                    <div className="stat-val">{order.tpAmountUsdt || "$0.00"}</div>
                </div>
            </div>
        </div>
    );
}

interface ActiveOrdersProps {
    onEdit?: (order: Order) => void;
    /** Resolves when OKX confirmed; rejects with a readable message when it refused. */
    onCancel?: (order: Order) => Promise<void>;
}

export default function ActiveOrders({
    onEdit,
    onCancel,
}: ActiveOrdersProps) {

    const rawOrders = useSelector((state: RootState) => state.ws.activeOrders);
    const pairFilter = useSelector((state: RootState) => state.pairFilter.pair);

    const [currentPage, setCurrentPage] = useState(1);

   

    const list = (Array.isArray(rawOrders) ? rawOrders : [])
        .filter(item => item !== null && item !== undefined && typeof item === 'object')
        .filter(item => matchesPair(item.instId, pairFilter))
        .map(mapOkxOrder);

    useEffect(() => {
        setCurrentPage(1);
    }, [list.length]);
    const itemsPerPage = 1;


    const totalPages = Math.ceil(list.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedList = list.slice(startIndex, startIndex + itemsPerPage);

    const [cancelling, setCancelling] = useState<Set<string | number>>(new Set());
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [confirmAll, setConfirmAll] = useState(false);

    /** Returns null on success, else a readable "<pair>: <reason>". */
    const runCancel = async (order: Order): Promise<string | null> => {
        if (!onCancel) return `${order.pair}: cancel tidak tersedia`;
        setCancelling((s) => new Set(s).add(order.id));
        try {
            await onCancel(order);
            return null;
        } catch (e: unknown) {
            return `${order.pair}: ${e instanceof Error ? e.message : String(e)}`;
        } finally {
            setCancelling((s) => {
                const next = new Set(s);
                next.delete(order.id);
                return next;
            });
        }
    };

    const handleCancel = async (order: Order) => {
        setCancelError(null);
        setCancelError(await runCancel(order));
    };

    /** Cancels every order currently listed (respects the navbar pair filter), one by one. */
    const handleCancelAll = async () => {
        setConfirmAll(false);
        setCancelError(null);
        const targets = list.filter((o) => o.instId);
        const failures: string[] = [];
        for (const o of targets) {
            const err = await runCancel(o);
            if (err) failures.push(err);
        }
        if (failures.length > 0) {
            setCancelError(`${failures.length} dari ${targets.length} order gagal di-cancel:\n${failures.join("\n")}`);
        }
    };

    const handleEdit = onEdit ? (order: Order) => onEdit(order) : undefined;

  

    return (
        <div className="active-orders-wrapper">
            <div className="orders-top-bar">
                <div className="title-group">
                    <span className="live-dot" />
                    <span className="section-title">ACTIVE ORDERS</span>
                    <span className="count-badge">{list.length}</span>
                    <PairFilterChip />
                </div>
                {list.length > 0 && onCancel && (
                    confirmAll ? (
                        <span className="cancel-all-confirm">
                            <button type="button" onClick={() => void handleCancelAll()} className="btn-cancel-all">
                                Ya, cancel {list.length}
                            </button>
                            <button type="button" onClick={() => setConfirmAll(false)} className="nav-btn">Batal</button>
                        </span>
                    ) : (
                        <button type="button" onClick={() => setConfirmAll(true)} className="btn-cancel-all" disabled={cancelling.size > 0}>
                            Cancel all
                        </button>
                    )
                )}
            </div>

            {cancelError && (
                <div className="orders-error" role="alert">
                    <span>{cancelError}</span>
                    <button type="button" onClick={() => setCancelError(null)} aria-label="Tutup pesan">×</button>
                </div>
            )}

            <div className="orders-scroll-viewport">
                {list.length === 0 ? (
                    <div className="no-orders">No active orders</div>
                ) : (
                    paginatedList.map((order) => (
                        <OrderCard
                            key={order.id}
                            order={order}
                            onCancel={(o) => void handleCancel(o)}
                            onEdit={handleEdit}
                            cancelling={cancelling.has(order.id)}
                        />
                    ))
                )}
            </div>

            {totalPages > 1 && (
                <div className="nav-row">
                    <button
                        className="nav-btn"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage(prev => prev - 1)}
                    >
                        ◀ Prev
                    </button>

                    <div className="dots">
                        {Array.from({ length: totalPages }).map((_, index) => (
                            <div
                                key={index}
                                className={`dot ${currentPage === index + 1 ? 'active' : ''}`}
                                onClick={() => setCurrentPage(index + 1)}
                            />
                        ))}
                    </div>

                    {/* Tombol Next */}
                    <button
                        className="nav-btn"
                        disabled={currentPage === totalPages}
                        onClick={() => setCurrentPage(currentPage + 1)}
                    >
                        Next ▶
                    </button>
                </div>
            )}
        </div>
    );
}

export type { Order, OrderType, ActiveOrdersProps };