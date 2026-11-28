import React, { useState, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import renderCoinSvg from '../render-coin/RenderCoin';
import { mapOkxPosition } from '../../utils/okxMappers';
import { progressTierOf } from '../../utils/riskTiers';
import ShareCard, { type ShareCardData } from '../share-card/ShareCard';
import PositionCloseControls from './PositionCloseControls';
import PairFilterChip from '../pair-search/PairFilterChip';
import { matchesPair } from '../../utils/pair';
import '../../style/OpenPosition.scss';

const OpenPositions: React.FC = () => {
    const allPositions = useSelector((state: RootState) => state.ws.activePositions);
    const pairFilter = useSelector((state: RootState) => state.pairFilter.pair);
    const activePositions = (allPositions || []).filter((p: { instId?: string } | null) => matchesPair(p?.instId, pairFilter));
    const scrollRef = useRef<HTMLDivElement>(null);
    const [cur, setCur] = useState(0);
    const [shareData, setShareData] = useState<ShareCardData | null>(null);

    const handleScrollNav = (dir: 'next' | 'prev') => {
        if (scrollRef.current) {
            const width = scrollRef.current.offsetWidth;
            scrollRef.current.scrollBy({ left: dir === 'next' ? width : -width, behavior: 'smooth' });
        }
    };

    const handleScrollUpdate = () => {
        if (scrollRef.current) {
            const index = Math.round(scrollRef.current.scrollLeft / scrollRef.current.offsetWidth);
            setCur(index);
        }
    };

    // Data fetch + WS stream start live in MyPortfolio's mount effect (the
    // parent that always renders this component) — starting them again here
    // would double-dispatch and double-open the private WS stream.
    if (activePositions.length === 0) {
        return pairFilter && allPositions?.length
            ? <div className="no-pos">Tidak ada posisi {pairFilter} <PairFilterChip /></div>
            : <div className="no-pos">No active positions</div>;
    }

    return (
        <div className="wrapper">
            <div className="card-outer">
                <div className="top-bar">
                    <span className="top-title"><span className="live-dot" />OPEN POSITIONS</span>
                    <PairFilterChip />
                    <span className="count-badge">{Math.min(cur + 1, activePositions.length)} / {activePositions.length}</span>
                </div>

                <div className="card-viewport" ref={scrollRef} onScroll={handleScrollUpdate}>
                    <div className="card-track">
                        {activePositions.map((rawPos: any) => {
                            const pos = mapOkxPosition(rawPos);
                            const pnlNum = parseFloat(pos.pnl.replace(/[^0-9.-]+/g, ""));
                            const isProfit = pnlNum >= 0;
                            // Leverage-normalized: how far the mark has traveled from
                            // entry toward liq, not raw price-distance (that alone just
                            // reflects leverage choice, not actual risk — see riskTiers.ts).
                            const liqTier = progressTierOf(pos.liqProgressPct);

                            return (
                                <div key={pos.id} className="pos-card">
                                    <div className="card-header">
                                        <div className="coin-info">
                                            <div className="coin-icon">{renderCoinSvg(pos.coin, 32)}</div>
                                            <div className="pair-text">
                                                <div className="pair-name">{pos.pair}</div>
                                                <div className="pill-group">
                                                    <span className={`pill ${pos.side === 'LONG' ? 'p-long' : 'p-short'}`}>{pos.side}</span>
                                                    <span className="pill p-lev">{pos.leverage}</span>
                                                    <span className="pill p-iso">{pos.type}</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="header-right">
                                            <button
                                                type="button"
                                                className="share-trigger-btn pos-share-btn"
                                                aria-label="Share posisi ini"
                                                title="Share"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setShareData({
                                                        coin: pos.coin,
                                                        pair: pos.pair,
                                                        side: pos.side,
                                                        leverage: pos.leverage,
                                                        marginType: pos.type,
                                                        status: 'OPEN',
                                                        pnlPct: pos.pnlPct,
                                                        pnlUsd: pos.pnl,
                                                        entryPrice: pos.entryPrice,
                                                        exitLabel: 'Mark price',
                                                        exitPrice: pos.markPrice,
                                                        stats: [
                                                            { label: 'Margin', value: pos.margin, sensitive: true },
                                                            { label: 'Size', value: `${pos.size} USD`, sensitive: true },
                                                            { label: 'Liq. price', value: pos.liqPrice },
                                                        ],
                                                    });
                                                }}
                                            >
                                                ⤴
                                            </button>
                                            <div className="header-bottom-pnl">
                                                <div className={`pnl-val ${isProfit ? 'green' : 'red'}`}>{pos.pnl}</div>
                                                <div className={`pnl-pct ${isProfit ? 'green' : 'red'}`}>{pos.pnlPct.toFixed(2)}% ROE</div>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="price-row">
                                        <div className="price-box"><div className="price-lbl">Entry</div><div className="price-val">{pos.entryPrice}</div></div>
                                        <div className="price-box"><div className="price-lbl">Mark</div><div className="price-val" style={{ color: isProfit ? '#10b981' : '#ef4444' }}>{pos.markPrice}</div></div>
                                    </div>
                                    <div className="stats-grid">
                                        <div className="stat-box"><div className="stat-lbl">Margin</div><div className="stat-val blue">{pos.margin}</div></div>
                                        <div className="stat-box"><div className="stat-lbl">Size</div><div className="stat-val">{pos.size} USD</div></div>
                                        <div className="stat-box"><div className="stat-lbl">Liq.</div><div className="stat-val liq-warn">{pos.liqPrice}</div></div>
                                    </div>

                                    <div className="liq-container">
                                        <div className="liq-range-labels">
                                            <span>Entry {pos.entryPrice}</span>
                                            <span>Liq {pos.liqPrice}</span>
                                        </div>
                                        <div className="bar-track">
                                            <div
                                                className={`bar-fill tier-${liqTier}`}
                                                style={{ width: `${pos.liqProgressPct}%` }}
                                            />
                                        </div>
                                        <div className="bar-footer">
                                            <span className="bar-lbl">Distance to Liq</span>
                                            <span
                                                className={`bar-val tier-${liqTier}`}
                                                title={`${pos.liqProgressPct.toFixed(0)}% of the way from entry to liquidation`}
                                            >
                                                {pos.liqDistancePct.toFixed(1)}% away
                                            </span>
                                        </div>
                                    </div>
                                    {rawPos?.instId && (
                                        <PositionCloseControls
                                            instId={String(rawPos.instId)}
                                            side={rawPos.posSide === 'long' ? 'LONG'
                                                : rawPos.posSide === 'short' ? 'SHORT'
                                                : parseFloat(rawPos.pos || '0') >= 0 ? 'LONG' : 'SHORT'}
                                            marginMode={rawPos.mgnMode === 'isolated' ? 'ISOLATED' : 'CROSS'}
                                        />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div className="nav-row">
                    <button className="nav-btn" onClick={() => handleScrollNav('prev')}>◀ Prev</button>
                    <div className="dots">
                        {activePositions.map((_, i) => (
                            <div key={i} className={`dot ${i === cur ? 'active' : ''}`} />
                        ))}
                    </div>
                    <button className="nav-btn" onClick={() => handleScrollNav('next')}>Next ▶</button>
                </div>
            </div>

            {shareData && <ShareCard data={shareData} onClose={() => setShareData(null)} />}
        </div>
    );
};

export default OpenPositions;