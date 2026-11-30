import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { APP_CONFIG } from "../../config/AppConfig";
import { api } from "../../services/apiClient";
import type { CandleDto, FundingRateDto, TickerDto } from "../../services/types";
import { setPairFilter } from "../../store/slices/PairFilterSlice";
import { matchesPair, toPair } from "../../utils/pair";
import { compactUsd, countdown, num, plain, signedPct, usd } from "./priceFormat";
import { useCurrency } from "../../currency/useCurrency";

interface Props {
    ticker: TickerDto | null;
    onClose: () => void;
}

const INST_ID = APP_CONFIG.defaultInstId; // BTC-USDT-SWAP
const PAIR = toPair(INST_ID) ?? "BTC-USDT";
const W = 348;
const H = 104;

/** Sparkline geometry for the last 24h closes (+ the live price as the final point). */
function useSpark(candles: CandleDto[], last: number | null, high: number | null, low: number | null) {
    return useMemo(() => {
        const closes = candles.map((c) => num(c.close)).filter((v): v is number => v !== null);
        if (last !== null) closes.push(last);
        if (closes.length < 2) return null;
        const lo = Math.min(...closes, low ?? Infinity);
        const hi = Math.max(...closes, high ?? -Infinity);
        const span = hi - lo || 1;
        const top = 12;
        const h = H - 24;
        const y = (v: number) => +(top + ((hi - v) / span) * h).toFixed(1);
        const pts = closes.map((v, i) => [+((i / (closes.length - 1)) * (W - 6) + 2).toFixed(1), y(v)] as const);
        const line = pts.map((p) => p.join(",")).join(" ");
        const base = top + h + 6;
        return {
            line,
            area: `${line} ${pts[pts.length - 1][0]},${base} ${pts[0][0]},${base}`,
            lastX: pts[pts.length - 1][0],
            lastY: pts[pts.length - 1][1],
            up: closes[closes.length - 1] >= closes[0],
            hiY: high !== null ? y(high) : null,
            loY: low !== null ? y(low) : null,
        };
    }, [candles, last, high, low]);
}

export default function BtcPricePopover({ ticker, onClose }: Props) {
    const { fmt } = useCurrency();
    const dispatch = useDispatch<AppDispatch>();
    const positions = useSelector((s: RootState) => s.ws.activePositions);

    const [candles, setCandles] = useState<CandleDto[]>([]);
    const [funding, setFunding] = useState<FundingRateDto | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        let alive = true;
        Promise.allSettled([api.getCandles(INST_ID), api.getFunding(INST_ID)])
            .then(([c, f]) => {
                if (!alive) return;
                if (c.status === "fulfilled") setCandles(c.value);
                if (f.status === "fulfilled") setFunding(f.value);
                const failed = [c, f].filter((r) => r.status === "rejected").length;
                setLoadError(failed ? `${failed} data gagal dimuat dari OKX` : null);
            });
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => {
            alive = false;
            clearInterval(id);
        };
    }, []);

    const last = num(ticker?.last);
    const open24 = num(ticker?.open24h);
    const change = num(ticker?.changePercent);
    const high = num(ticker?.high24h);
    const low = num(ticker?.low24h);
    const vol = num(ticker?.volCcy24h);
    const spark = useSpark(candles, last, high, low);
    const rangePct = last !== null && high !== null && low !== null && high > low
        ? Math.min(100, Math.max(0, ((last - low) / (high - low)) * 100)) : null;
    const rate = num(funding?.fundingRate);
    const fundingAt = num(funding?.fundingTime ?? funding?.nextFundingTime);

    const btcPositions = (Array.isArray(positions) ? positions : []).filter((p: { instId?: string } | null) => matchesPair(p?.instId, PAIR));
    const posUpl = btcPositions.reduce((s: number, p: { upl?: string }) => s + (num(p?.upl) ?? 0), 0);
    const posSide = btcPositions.length === 1
        ? ((btcPositions[0]?.posSide === "short" || (num(btcPositions[0]?.pos) ?? 0) < 0) ? "SHORT" : "LONG") : null;

    // Narrow the lists (positions, orders, history) to BTC.
    const filterBtc = () => {
        dispatch(setPairFilter(PAIR));
        onClose();
    };

    // Open the position calculator page.
    const calcBtc = () => {
        window.location.hash = "#/calc";
        onClose();
    };

    return (
        <div className="pp" role="dialog" aria-label="Detail harga BTC">
            <div className="pp-head">
                <span className="pp-coin" aria-hidden="true">₿</span>
                <div className="pp-title">
                    <span>{PAIR}</span>
                    <span className="pp-muted">Perpetual · OKX · live</span>
                </div>
                <button type="button" className="pp-icon-btn" aria-label="Tutup" onClick={onClose}>×</button>
            </div>

            <div className="pp-price-row">
                <span className="pp-price">{last === null ? "—" : `$${plain(last)}`}</span>
                {change !== null && (
                    <span className={`pp-chg ${change < 0 ? "neg" : "pos"}`}>{change < 0 ? "▼" : "▲"} {signedPct(change)}</span>
                )}
            </div>
            <div className="pp-sub">
                {last !== null && open24 !== null
                    ? `${last - open24 >= 0 ? "+" : "−"}${usd(Math.abs(last - open24))} dalam 24 jam`
                    : "Perubahan 24 jam belum tersedia"}
            </div>

            <div className="pp-spark">
                {spark ? (
                    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img"
                         aria-label={`Grafik harga BTC 24 jam, ${spark.up ? "naik" : "turun"} ke ${plain(last)}`}>
                        {spark.hiY !== null && <line className="pp-guide" x1="0" x2={W} y1={spark.hiY} y2={spark.hiY} />}
                        {spark.loY !== null && <line className="pp-guide" x1="0" x2={W} y1={spark.loY} y2={spark.loY} />}
                        {spark.hiY !== null && <text className="pp-axis" x={W - 2} y={spark.hiY - 3} textAnchor="end">H {plain(high)}</text>}
                        {spark.loY !== null && <text className="pp-axis" x={W - 2} y={spark.loY + 11} textAnchor="end">L {plain(low)}</text>}
                        <polygon className={`pp-area ${spark.up ? "pos" : "neg"}`} points={spark.area} />
                        <polyline className={`pp-line ${spark.up ? "pos" : "neg"}`} points={spark.line} />
                        <circle className={`pp-dot ${spark.up ? "pos" : "neg"}`} cx={spark.lastX} cy={spark.lastY} r="3.5" />
                    </svg>
                ) : <div className="pp-spark-empty">{loadError ? "Grafik tidak tersedia" : "Memuat grafik…"}</div>}
                <div className="pp-axis-row"><span>24 jam lalu</span><span>12 jam</span><span>sekarang</span></div>
            </div>

            <div className="pp-range">
                <div className="pp-range-head"><span>Rentang 24 jam</span>{rangePct !== null && <span className="pp-muted">posisi harga {Math.round(rangePct)}%</span>}</div>
                <div className="pp-range-bar" aria-hidden="true">
                    {rangePct !== null && <span className="pp-range-mark" style={{ left: `${rangePct}%` }} />}
                </div>
                <div className="pp-range-ends"><span className="neg">{plain(low)}</span><span className="pos">{plain(high)}</span></div>
            </div>

            <div className="pp-stats">
                <div className="pp-stat">
                    <div className="pp-stat-l">Funding rate</div>
                    <div className={`pp-stat-v ${rate !== null && rate < 0 ? "neg" : "pos"}`}>{rate === null ? "—" : signedPct(rate * 100, 4)}</div>
                    <div className="pp-stat-s">{rate === null ? "" : rate >= 0 ? "long bayar short" : "short bayar long"}</div>
                </div>
                <div className="pp-stat">
                    <div className="pp-stat-l">Funding berikutnya</div>
                    <div className="pp-stat-v mono">{countdown(fundingAt, now)}</div>
                    <div className="pp-stat-s">
                        {fundingAt === null ? "" : `pukul ${new Date(fundingAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB`}
                    </div>
                </div>
                <div className="pp-stat">
                    <div className="pp-stat-l">Volume 24 jam</div>
                    <div className="pp-stat-v">{vol !== null && last !== null ? compactUsd(vol * last) : "—"}</div>
                    <div className="pp-stat-s">{vol !== null ? `${plain(vol, 0)} BTC` : ""}</div>
                </div>
                <div className="pp-stat">
                    <div className="pp-stat-l">Open 24 jam</div>
                    <div className="pp-stat-v">{open24 === null ? "—" : `$${plain(open24)}`}</div>
                    <div className="pp-stat-s">{open24 === null ? "" : "harga 24 jam lalu"}</div>
                </div>
            </div>

            {btcPositions.length > 0 && (
                <div className="pp-pos">
                    {posSide
                        ? <span className={`pp-side ${posSide === "LONG" ? "long" : "short"}`}>{posSide === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>
                        : <span className="pp-side">{btcPositions.length} posisi</span>}
                    <span>Posisi BTC di wallet aktif</span>
                    <b className={posUpl < 0 ? "neg" : "pos"}>{posUpl < 0 ? "−" : "+"}{fmt(Math.abs(posUpl))}</b>
                </div>
            )}

            {loadError && <div className="pp-error" role="alert">{loadError}</div>}

            <div className="pp-actions">
                <button type="button" className="pp-btn" onClick={filterBtc}>Filter BTC</button>
                <button type="button" className="pp-btn primary" onClick={calcBtc}>Hitung posisi →</button>
            </div>
        </div>
    );
}
