import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import "../../style/ActiveOrders.scss";
import { useState, useEffect } from "react";
import renderCoinSvg from '../render-coin/RenderCoin';
import { mapOkxOrder, type Order, type OrderType } from "../../utils/okxMappers";
import { matchesPair } from "../../utils/pair";
import PairFilterChip from "../pair-search/PairFilterChip";
import { useCurrency } from "../../currency/useCurrency";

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
}

/** Read-only card: orders can only be placed, changed or cancelled in OKX itself. */
function OrderCard({ order }: OrderCardProps) {
    const { fmt } = useCurrency();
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
                    <div className="stat-val">{fmt(order.tpAmountUsdtValue ?? 0)}</div>
                </div>
            </div>
        </div>
    );
}

export default function ActiveOrders() {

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


    return (
        <div className="active-orders-wrapper">
            <div className="orders-top-bar">
                <div className="title-group">
                    <span className="live-dot" />
                    <span className="section-title">ACTIVE ORDERS</span>
                    <span className="count-badge">{list.length}</span>
                    <PairFilterChip />
                </div>
            </div>

            <div className="orders-scroll-viewport">
                {list.length === 0 ? (
                    <div className="no-orders">No active orders</div>
                ) : (
                    paginatedList.map((order) => (
                        <OrderCard key={order.id} order={order} />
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

export type { Order, OrderType };
