import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../services/apiClient";
import type { CandleDto } from "../../services/types";
import type { OrderSide } from "../../services/tradingTypes";

const BARS = [
    { value: "15m", label: "15m", limit: 96 },
    { value: "1H", label: "1H", limit: 96 },
    { value: "4H", label: "4H", limit: 90 },
] as const;
type Bar = (typeof BARS)[number]["value"];

const HEIGHT = 320;
const PAD = { top: 14, right: 78, bottom: 22, left: 8 };
const REFRESH_MS = 30_000;

interface Props {
    instId: string;
    side: OrderSide;
    /** Limit price, or the server's market estimate; null = use the last close. */
    entry: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
}

interface Candle { ts: number; o: number; h: number; l: number; c: number }

const toCandle = (d: CandleDto): Candle | null => {
    const o = Number(d.open), h = Number(d.high), l = Number(d.low), c = Number(d.close);
    return [o, h, l, c].every(Number.isFinite) ? { ts: d.ts, o, h, l, c } : null;
};

const fmtPrice = (v: number) => {
    const abs = Math.abs(v);
    const digits = abs >= 1000 ? 1 : abs >= 10 ? 2 : abs >= 1 ? 4 : 6;
    return v.toLocaleString("en-US", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits });
};

const pctFrom = (from: number, to: number) => ((to - from) / from) * 100;

function useWidth<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, width] as const;
}

/**
 * Price chart of the pair being traded, with the planned entry, stop loss and
 * take profit drawn on it (risk / reward zones), so the plan is visible before
 * the order is sent. Candles come from GET /api/market/candles.
 */
export default function PlanChart({ instId, side, entry, stopLoss, takeProfit }: Props) {
    const [bar, setBar] = useState<Bar>("1H");
    const [wrapRef, width] = useWidth<HTMLDivElement>();

    // requestKey pattern: loading is derived, a stale response never wins.
    const requestKey = `${instId}|${bar}`;
    const [result, setResult] = useState<{ key: string; candles: Candle[]; error: string | null }>({ key: "", candles: [], error: null });
    useEffect(() => {
        let alive = true;
        const limit = BARS.find((b) => b.value === bar)?.limit ?? 96;
        const load = () => api.getCandles(instId, bar, limit)
            .then((rows) => {
                if (alive) setResult({ key: requestKey, candles: rows.map(toCandle).filter((c): c is Candle => c !== null), error: null });
            })
            .catch((e: unknown) => {
                if (alive) setResult((prev) => ({ key: requestKey, candles: prev.key === requestKey ? prev.candles : [], error: e instanceof Error ? e.message : "Gagal memuat chart" }));
            });
        void load();
        const id = setInterval(load, REFRESH_MS);
        return () => {
            alive = false;
            clearInterval(id);
        };
    }, [instId, bar, requestKey]);

    const candles = useMemo(() => (result.key === requestKey ? result.candles : []), [result, requestKey]);
    const loading = result.key !== requestKey;
    const last = candles.length ? candles[candles.length - 1].c : null;
    const entryPx = entry ?? last;

    const geo = useMemo(() => {
        if (!candles.length || width < 120) return null;
        const lines = [entryPx, stopLoss, takeProfit].filter((v): v is number => v !== null && v > 0);
        let lo = Math.min(...candles.map((c) => c.l), ...lines);
        let hi = Math.max(...candles.map((c) => c.h), ...lines);
        const pad = (hi - lo) * 0.06 || hi * 0.01;
        lo -= pad;
        hi += pad;
        const innerW = width - PAD.left - PAD.right;
        const innerH = HEIGHT - PAD.top - PAD.bottom;
        const step = innerW / candles.length;
        const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * innerH;
        const x = (i: number) => PAD.left + step * i + step / 2;
        const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * (1 - f));
        const timeIdx = [0, 0.33, 0.66].map((f) => Math.floor(candles.length * f)).concat(candles.length - 1);
        return { y, x, step, innerW, ticks, timeIdx };
    }, [candles, width, entryPx, stopLoss, takeProfit]);

    const long = side === "LONG";
    const slWrongSide = entryPx !== null && stopLoss !== null && (long ? stopLoss >= entryPx : stopLoss <= entryPx);
    const tpWrongSide = entryPx !== null && takeProfit !== null && (long ? takeProfit <= entryPx : takeProfit >= entryPx);
    const rr = entryPx !== null && stopLoss !== null && takeProfit !== null && !slWrongSide && !tpWrongSide
        ? Math.abs(takeProfit - entryPx) / Math.abs(entryPx - stopLoss)
        : null;

    const fmtTime = (ts: number) => {
        const d = new Date(ts);
        return bar === "4H"
            ? d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", timeZone: "Asia/Jakarta" })
            : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
    };

    const zoneX = geo ? PAD.left + geo.innerW * 0.72 : 0;
    const zoneW = geo ? PAD.left + geo.innerW - zoneX : 0;

    return (
        <section className="card pc" aria-labelledby="pc-title">
            <div className="card-header">
                <span className="card-title" id="pc-title">Rencana · {instId.replace("-SWAP", "")}</span>
                <div className="pc-bars" role="group" aria-label="Timeframe">
                    {BARS.map((b) => (
                        <button key={b.value} type="button" className={bar === b.value ? "active" : ""}
                                aria-pressed={bar === b.value} onClick={() => setBar(b.value)}>{b.label}</button>
                    ))}
                </div>
            </div>

            <div className="pc-legend">
                <span className="pc-key entry">Entry {entryPx !== null ? fmtPrice(entryPx) : "—"}{entry === null && last !== null ? " (harga terakhir)" : ""}</span>
                <span className="pc-key sl">SL {stopLoss !== null ? `${fmtPrice(stopLoss)}${entryPx ? ` (${pctFrom(entryPx, stopLoss).toFixed(2)}%)` : ""}` : "—"}</span>
                <span className="pc-key tp">TP {takeProfit !== null ? `${fmtPrice(takeProfit)}${entryPx ? ` (${pctFrom(entryPx, takeProfit) >= 0 ? "+" : ""}${pctFrom(entryPx, takeProfit).toFixed(2)}%)` : ""}` : "—"}</span>
                <span className="pc-key rr">R:R {rr !== null ? `1 : ${rr.toFixed(2)}` : "—"}</span>
            </div>
            {(slWrongSide || tpWrongSide) && (
                <div className="pc-warn" role="alert">
                    {slWrongSide && `Stop loss ada di sisi yang salah untuk ${side}. `}
                    {tpWrongSide && `Take profit ada di sisi yang salah untuk ${side}.`}
                </div>
            )}

            <div className="pc-wrap" ref={wrapRef}>
                {!geo ? (
                    <div className="pc-empty" style={{ height: HEIGHT }} role={result.error ? "alert" : undefined}>
                        {result.error && !loading ? `Chart tidak bisa dimuat: ${result.error}` : "Memuat chart…"}
                    </div>
                ) : (
                    <svg width={width} height={HEIGHT} role="img"
                         aria-label={`Chart ${instId} ${bar} dengan garis entry, stop loss dan take profit`}>
                        {geo.ticks.map((t) => (
                            <g key={t}>
                                <line className="pc-grid" x1={PAD.left} x2={PAD.left + geo.innerW} y1={geo.y(t)} y2={geo.y(t)} />
                                <text className="pc-axis" x={width - 4} y={geo.y(t) + 3} textAnchor="end">{fmtPrice(t)}</text>
                            </g>
                        ))}
                        {geo.timeIdx.map((i, k) => (
                            <text key={i} className="pc-axis" x={k === 0 ? PAD.left : geo.x(i)} y={HEIGHT - 6}
                                  textAnchor={k === 0 ? "start" : k === geo.timeIdx.length - 1 ? "end" : "middle"}>{fmtTime(candles[i].ts)}</text>
                        ))}

                        {entryPx !== null && stopLoss !== null && !slWrongSide && (
                            <rect className="pc-zone risk" x={zoneX} width={zoneW}
                                  y={Math.min(geo.y(entryPx), geo.y(stopLoss))} height={Math.abs(geo.y(entryPx) - geo.y(stopLoss))} />
                        )}
                        {entryPx !== null && takeProfit !== null && !tpWrongSide && (
                            <rect className="pc-zone reward" x={zoneX} width={zoneW}
                                  y={Math.min(geo.y(entryPx), geo.y(takeProfit))} height={Math.abs(geo.y(entryPx) - geo.y(takeProfit))} />
                        )}

                        {candles.map((c, i) => {
                            const up = c.c >= c.o;
                            const bw = Math.max(1, geo.step * 0.62);
                            const top = geo.y(Math.max(c.o, c.c));
                            return (
                                <g key={c.ts} className={up ? "pc-up" : "pc-down"}>
                                    <line x1={geo.x(i)} x2={geo.x(i)} y1={geo.y(c.h)} y2={geo.y(c.l)} />
                                    <rect x={geo.x(i) - bw / 2} y={top} width={bw} height={Math.max(1, geo.y(Math.min(c.o, c.c)) - top)} />
                                </g>
                            );
                        })}

                        {last !== null && <PriceLine y={geo.y(last)} x2={PAD.left + geo.innerW} width={width} cls="last" label={fmtPrice(last)} />}
                        {takeProfit !== null && <PriceLine y={geo.y(takeProfit)} x2={PAD.left + geo.innerW} width={width} cls="tp" label={`TP ${fmtPrice(takeProfit)}`} />}
                        {stopLoss !== null && <PriceLine y={geo.y(stopLoss)} x2={PAD.left + geo.innerW} width={width} cls="sl" label={`SL ${fmtPrice(stopLoss)}`} />}
                        {entryPx !== null && <PriceLine y={geo.y(entryPx)} x2={PAD.left + geo.innerW} width={width} cls="entry" label={`${entry === null ? "≈ " : ""}${fmtPrice(entryPx)}`} />}
                    </svg>
                )}
            </div>
        </section>
    );
}

function PriceLine({ y, x2, width, cls, label }: { y: number; x2: number; width: number; cls: string; label: string }) {
    const w = Math.min(PAD.right - 4, label.length * 6 + 10);
    return (
        <g className={`pc-line ${cls}`}>
            <line x1={PAD.left} x2={x2} y1={y} y2={y} />
            <rect x={width - w - 2} y={y - 8} width={w} height={16} rx={3} />
            <text x={width - 6} y={y + 3.5} textAnchor="end">{label}</text>
        </g>
    );
}
