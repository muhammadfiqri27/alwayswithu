import { useEffect, useState } from "react";
import { api } from "../../services/apiClient";
import { wilderAtr } from "../../utils/atr";
import { fmtPx } from "../../utils/closedTrades";
import { parseInput, priceString } from "../position-calculator/positionCalc";
import "../../style/AtrTool.scss";

const BARS = ["5m", "15m", "1H", "4H", "1D"] as const;
const PERIODS = [7, 14, 21] as const;
const MULTIPLES = [1, 1.5, 2, 3] as const;
const STORAGE_KEY = "atrTool.v1";
/** Enough history for the smoothing to settle on TradingView's number. */
const CANDLES = 300;

type Bar = (typeof BARS)[number];
type Source = "okx" | "manual" | "none";

function loadSaved(): { bar: Bar; period: number } {
    try {
        const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as { bar?: string; period?: number };
        return {
            bar: (BARS as readonly string[]).includes(raw.bar ?? "") ? (raw.bar as Bar) : "1H",
            period: (PERIODS as readonly number[]).includes(raw.period ?? 0) ? (raw.period as number) : 14,
        };
    } catch {
        return { bar: "1H", period: 14 }; // storage unavailable or corrupt
    }
}

/** One more try after a short pause: a phone that just woke up or a brief network drop usually clears. */
async function retryOnce<T>(fn: () => Promise<T>, pauseMs = 1200): Promise<T> {
    try {
        return await fn();
    } catch {
        await new Promise((r) => setTimeout(r, pauseMs));
        return fn();
    }
}

/** Short reason for the card, e.g. "OKX 50011: Too Many Requests (server SIN)" or "koneksi gagal". */
function reasonOf(err: unknown): string {
    const msg = err instanceof Error ? err.message : String(err ?? "");
    if (err instanceof TypeError || /failed to fetch|load failed|network/i.test(msg)) return "koneksi ke server gagal";
    return msg.replace(/^API \d+:\s*/, "").slice(0, 120) || "gagal";
}

const atrText = (v: number) => String(Number(v.toPrecision(5)));
const pct = (v: number) => `${(v * 100).toFixed(2)}%`;

/**
 * ATR helper next to the position calculator. It never feeds the calculator: it only shows how far
 * price typically moves (ATR in price and in % of price) and the price levels 1x to 3x ATR away.
 * Price and ATR fill in from OKX when the pair (or timeframe) changes, and both fields can be typed
 * over, e.g. with the ATR value from TradingView. Read-only: public ticker and candle data only.
 */
export default function AtrTool({ instId }: { instId: string }) {
    const [saved] = useState(loadSaved);
    const [bar, setBar] = useState<Bar>(saved.bar);
    const [period, setPeriod] = useState<number>(saved.period);
    const [priceStr, setPriceStr] = useState("");
    const [atrStr, setAtrStr] = useState("");
    const [priceSrc, setPriceSrc] = useState<Source>("none");
    const [atrSrc, setAtrSrc] = useState<Source>("none");

    useEffect(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ bar, period }));
        } catch {
            /* storage unavailable: the choice just is not remembered */
        }
    }, [bar, period]);

    // Fills price and ATR from OKX. A newer request (pair/timeframe changed, or refresh) makes older ones stale.
    // One request per (pair, timeframe, period, refresh click). "Loading" is simply "the last finished request is
    // not the current one", so nothing needs to set state synchronously inside the effect.
    const [refreshN, setRefreshN] = useState(0);
    const [done, setDone] = useState<{ key: string; problems: string[] } | null>(null);
    const key = `${instId}|${bar}|${period}|${refreshN}`;
    const loading = done?.key !== key;
    const problems = !loading && done ? done.problems : [];

    // Whatever fails to load is cleared, never left over from the previous pair: the ATR of one coin is
    // meaningless for another. While loading, the old numbers are dimmed (aria-busy on the card).
    useEffect(() => {
        let alive = true;
        void Promise.allSettled([
            retryOnce(() => api.getTicker(instId)),
            retryOnce(() => api.getCandles(instId, bar, CANDLES)),
        ]).then(([t, c]) => {
            if (!alive) return;
            const failed: string[] = [];
            if (t.status === "fulfilled" && Number(t.value.last) > 0) {
                setPriceStr(priceString(Number(t.value.last)));
                setPriceSrc("okx");
            } else {
                setPriceStr("");
                setPriceSrc("none");
                failed.push(t.status === "rejected" ? `harga (${reasonOf(t.reason)})` : "harga (OKX tidak kirim harga)");
            }
            const atrValue = c.status === "fulfilled"
                ? wilderAtr(c.value.map((k) => ({ high: Number(k.high), low: Number(k.low), close: Number(k.close) })), period)
                : null;
            if (atrValue !== null) {
                setAtrStr(atrText(atrValue));
                setAtrSrc("okx");
            } else {
                setAtrStr("");
                setAtrSrc("none");
                failed.push(c.status === "fulfilled" ? "ATR (candle kurang)" : `ATR (${reasonOf(c.reason)})`);
            }
            setDone({ key, problems: failed });
        });
        return () => { alive = false; };
    }, [instId, bar, period, key]);

    const price = parseInput(priceStr);
    const atr = parseInput(atrStr);
    const ready = price > 0 && atr > 0;
    const coin = instId.replace(/-USDT-SWAP$/, "");
    const tag = (s: Source) => (s === "okx" ? `OKX · ${bar} · ${period}` : s === "manual" ? "manual" : "");

    return (
        <section className="card atr-tool" aria-labelledby="atr-title" aria-busy={loading}>
            <div className="card-header">
                <span className="card-title" id="atr-title">ATR {coin}</span>
                <button type="button" className="pc-chip" onClick={() => setRefreshN((n) => n + 1)}
                        disabled={loading} title="Ambil ulang harga dan ATR dari OKX (menimpa isian manual)">
                    {loading ? "Memuat…" : "↻ OKX"}
                </button>
            </div>
            <p className="atr-sub">Cuma alat bantu: nggak mengubah hitungan kalkulator. Ganti pair di kalkulator, harga dan ATR ikut terisi.</p>

            <div className="atr-opts">
                <div className="pc-presets" role="group" aria-label="Timeframe">
                    {BARS.map((b) => (
                        <button key={b} type="button" className={bar === b ? "active" : ""} aria-pressed={bar === b} onClick={() => setBar(b)}>{b}</button>
                    ))}
                </div>
                <div className="pc-presets" role="group" aria-label="Periode ATR">
                    {PERIODS.map((p) => (
                        <button key={p} type="button" className={period === p ? "active" : ""} aria-pressed={period === p} onClick={() => setPeriod(p)}>ATR {p}</button>
                    ))}
                </div>
            </div>

            <div className="atr-inputs">
                <label className="pc-field">
                    <span className="pc-label-row">Harga sekarang<small className="atr-src">{tag(priceSrc)}</small></span>
                    <input inputMode="decimal" value={priceStr} placeholder="mis. 65000"
                           onChange={(e) => { setPriceStr(e.target.value); setPriceSrc("manual"); }} />
                </label>
                <label className="pc-field">
                    <span className="pc-label-row">ATR (harga)<small className="atr-src">{tag(atrSrc)}</small></span>
                    <input inputMode="decimal" value={atrStr} placeholder="isi dari TradingView"
                           onChange={(e) => { setAtrStr(e.target.value); setAtrSrc("manual"); }} />
                </label>
            </div>

            {problems.length > 0 && (
                <span className="pc-error" role="alert">{problems.join(" dan ")} belum bisa diambil dari OKX. Isi manual atau coba lagi.</span>
            )}

            {ready ? (
                <>
                    <dl className="atr-main">
                        <div><dt>ATR dalam %</dt><dd>{pct(atr / price)}</dd></div>
                        <div><dt>ATR</dt><dd>{fmtPx(atr)}</dd></div>
                    </dl>
                    <table className="atr-table">
                        <caption className="sr-only">Level harga pada kelipatan ATR dari harga sekarang</caption>
                        <thead>
                            <tr><th scope="col">× ATR</th><th scope="col">Jarak</th><th scope="col">Di bawah (long)</th><th scope="col">Di atas (short)</th></tr>
                        </thead>
                        <tbody>
                            {MULTIPLES.map((m) => {
                                const d = atr * m;
                                return (
                                    <tr key={m}>
                                        <th scope="row">{m}×</th>
                                        <td>{fmtPx(d)}<small>{pct(d / price)}</small></td>
                                        <td className="neg">{fmtPx(price - d)}</td>
                                        <td className="neg">{fmtPx(price + d)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    <p className="atr-note">
                        ATR OKX dihitung seperti TradingView (Wilder, candle yang berjalan ikut). Selisih kecil bisa muncul kalau simbol atau
                        timeframe di TradingView beda; isi manual kalau mau angka TradingView persis.
                    </p>
                </>
            ) : (
                !loading && <div className="pc-empty">Isi harga dan ATR.</div>
            )}
        </section>
    );
}
