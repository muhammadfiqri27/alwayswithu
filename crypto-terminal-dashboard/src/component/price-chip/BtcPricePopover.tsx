import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { APP_CONFIG } from "../../config/AppConfig";
import { api } from "../../services/apiClient";
import type { CandleDto, FundingRateDto, PriceAlertDto, PriceDirection, TickerDto } from "../../services/types";
import { setPairFilter } from "../../store/slices/PairFilterSlice";
import { matchesPair, toPair } from "../../utils/pair";
import { compactUsd, countdown, num, plain, signedPct, usd } from "./priceFormat";

interface Props {
    ticker: TickerDto | null;
    onClose: () => void;
}

const INST_ID = APP_CONFIG.defaultInstId; // BTC-USDT-SWAP
const PAIR = toPair(INST_ID) ?? "BTC-USDT";
const W = 348;
const H = 104;
const QUICK = [1, 2, 5];

const errText = (e: unknown, fallback: string) =>
    e instanceof Error ? e.message.replace(/^API \d+:\s*/, "") : fallback;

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
    const dispatch = useDispatch<AppDispatch>();
    const positions = useSelector((s: RootState) => s.ws.activePositions);
    const [view, setView] = useState<"detail" | "alert">("detail");

    const [candles, setCandles] = useState<CandleDto[]>([]);
    const [funding, setFunding] = useState<FundingRateDto | null>(null);
    const [alerts, setAlerts] = useState<PriceAlertDto[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());

    const reloadAlerts = () => api.listPriceAlerts(INST_ID).then(setAlerts);

    useEffect(() => {
        let alive = true;
        Promise.allSettled([api.getCandles(INST_ID), api.getFunding(INST_ID), api.listPriceAlerts(INST_ID)])
            .then(([c, f, a]) => {
                if (!alive) return;
                if (c.status === "fulfilled") setCandles(c.value);
                if (f.status === "fulfilled") setFunding(f.value);
                if (a.status === "fulfilled") setAlerts(a.value);
                const failed = [c, f, a].filter((r) => r.status === "rejected").length;
                setLoadError(failed ? `${failed} data gagal dimuat dari backend/OKX` : null);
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
    const activeAlerts = alerts.filter((a) => a.active);

    const btcPositions = (Array.isArray(positions) ? positions : []).filter((p: { instId?: string } | null) => matchesPair(p?.instId, PAIR));
    const posUpl = btcPositions.reduce((s: number, p: { upl?: string }) => s + (num(p?.upl) ?? 0), 0);
    const posSide = btcPositions.length === 1
        ? ((btcPositions[0]?.posSide === "short" || (num(btcPositions[0]?.pos) ?? 0) < 0) ? "SHORT" : "LONG") : null;

    const orderBtc = () => {
        dispatch(setPairFilter(PAIR));
        if (window.location.hash.startsWith("#/journal")) window.location.hash = "#/";
        onClose();
    };

    if (view === "alert") {
        return (
            <AlertView last={last} alerts={alerts} onBack={() => setView("detail")} onClose={onClose}
                       onChanged={() => reloadAlerts().catch(() => undefined)} />
        );
    }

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
                    <div className="pp-stat-l">Alert aktif</div>
                    <div className="pp-stat-v">{activeAlerts.length}</div>
                    <div className="pp-stat-s">
                        {activeAlerts.slice(0, 2).map((a) => `${a.direction === "ABOVE" ? "≥" : "≤"} ${plain(a.price, 0)}`).join(" · ")}
                    </div>
                </div>
            </div>

            {btcPositions.length > 0 && (
                <div className="pp-pos">
                    {posSide
                        ? <span className={`pp-side ${posSide === "LONG" ? "long" : "short"}`}>{posSide === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>
                        : <span className="pp-side">{btcPositions.length} posisi</span>}
                    <span>Posisi BTC di wallet aktif</span>
                    <b className={posUpl < 0 ? "neg" : "pos"}>{posUpl < 0 ? "−" : "+"}{usd(Math.abs(posUpl))}</b>
                </div>
            )}

            {loadError && <div className="pp-error" role="alert">{loadError}</div>}

            <div className="pp-actions">
                <button type="button" className="pp-btn" onClick={() => setView("alert")}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
                    </svg>
                    Alert harga
                </button>
                <button type="button" className="pp-btn primary" onClick={orderBtc}>Order BTC →</button>
            </div>
        </div>
    );
}

function AlertView({ last, alerts, onBack, onClose, onChanged }: {
    last: number | null;
    alerts: PriceAlertDto[];
    onBack: () => void;
    onClose: () => void;
    onChanged: () => void;
}) {
    const [dir, setDir] = useState<PriceDirection>("ABOVE");
    const [priceText, setPriceText] = useState(() => (last ? String(Math.round(last * 1.02)) : ""));
    const [once, setOnce] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<number | null>(null);

    const price = num(priceText.replace(/,/g, ""));
    const pct = price !== null && last ? ((price - last) / last) * 100 : null;
    const wrongSide = price !== null && last !== null && (dir === "ABOVE" ? price <= last : price >= last);

    const pickDir = (d: PriceDirection) => {
        setDir(d);
        if (last) setPriceText(String(Math.round(last * (d === "ABOVE" ? 1.02 : 0.98))));
    };

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (price === null || price <= 0) {
            setError("Isi harga yang valid (> 0)");
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await api.createPriceAlert({ instId: INST_ID, direction: dir, price, once });
            onChanged();
        } catch (err) {
            setError(errText(err, "Gagal memasang alert"));
        } finally {
            setSaving(false);
        }
    };

    const remove = async (id: number) => {
        setDeleting(id);
        setError(null);
        try {
            await api.deletePriceAlert(id);
            onChanged();
        } catch (err) {
            setError(errText(err, "Gagal menghapus alert"));
        } finally {
            setDeleting(null);
        }
    };

    const shown = [...alerts].sort((a, b) => Number(b.active) - Number(a.active)).slice(0, 8);

    return (
        <div className="pp" role="dialog" aria-label="Alert harga BTC">
            <div className="pp-head bordered">
                <button type="button" className="pp-icon-btn" aria-label="Kembali ke detail harga" onClick={onBack}>‹</button>
                <div className="pp-title">
                    <span>Alert harga BTC</span>
                    <span className="pp-muted">Sekarang <b>{last === null ? "—" : `$${plain(last)}`}</b></span>
                </div>
                <button type="button" className="pp-icon-btn" aria-label="Tutup" onClick={onClose}>×</button>
            </div>

            <form className="pp-form" onSubmit={submit} noValidate>
                <div className="pp-label">Kirim notifikasi kalau harga BTC…</div>
                <div className="pp-dir" role="radiogroup" aria-label="Arah">
                    <button type="button" role="radio" aria-checked={dir === "ABOVE"} className={`up ${dir === "ABOVE" ? "on" : ""}`}
                            onClick={() => pickDir("ABOVE")}>▲ Naik di atas</button>
                    <button type="button" role="radio" aria-checked={dir === "BELOW"} className={`down ${dir === "BELOW" ? "on" : ""}`}
                            onClick={() => pickDir("BELOW")}>▼ Turun di bawah</button>
                </div>

                <label className="pp-field">
                    <span>Harga (USDT)</span>
                    <input inputMode="decimal" value={priceText} maxLength={16} autoComplete="off"
                           onChange={(e) => setPriceText(e.target.value)} />
                    <span className={wrongSide ? "pp-warn" : "pp-muted"}>
                        {wrongSide ? "Harga ini sudah terlewati — alert akan langsung terkirim"
                            : pct === null ? "" : `${signedPct(pct)} dari harga sekarang`}
                    </span>
                </label>

                <div className="pp-quick">
                    {QUICK.map((q) => {
                        const s = dir === "ABOVE" ? q : -q;
                        return (
                            <button key={q} type="button" disabled={!last}
                                    onClick={() => last && setPriceText(String(Math.round(last * (1 + s / 100))))}>
                                {s > 0 ? "+" : "−"}{q}%
                            </button>
                        );
                    })}
                </div>

                <label className="pp-check">
                    <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} />
                    Sekali saja — nonaktif setelah notifikasi terkirim
                </label>

                {error && <div className="pp-error" role="alert">{error}</div>}

                <button type="submit" className="pp-btn primary big" disabled={saving}>{saving ? "Memasang…" : "Pasang alert"}</button>
            </form>

            <div className="pp-list">
                <div className="pp-list-head"><b>Alert</b><span className="pp-muted">{alerts.filter((a) => a.active).length} aktif · {PAIR}</span></div>
                {shown.length === 0 && <div className="pp-muted pp-empty">Belum ada alert.</div>}
                {shown.map((a) => {
                    const d = last ? ((a.price - last) / last) * 100 : null;
                    const status = !a.active ? `terkirim${a.triggerPrice ? ` @ ${plain(a.triggerPrice)}` : ""}`
                        : !a.armed ? "menunggu harga balik" : d === null ? "aktif" : signedPct(d);
                    return (
                        <div key={a.id} className={`pp-alert ${a.active ? "" : "done"}`}>
                            <span className={`pp-alert-dir ${a.direction === "ABOVE" ? "up" : "down"}`}>{a.direction === "ABOVE" ? "▲ ≥" : "▼ ≤"}</span>
                            <span className="pp-alert-price">${plain(a.price)}</span>
                            <span className="pp-muted">{status}{a.once ? "" : " · berulang"}</span>
                            <button type="button" className="pp-icon-btn sm" aria-label={`Hapus alert ${plain(a.price)}`}
                                    disabled={deleting === a.id} onClick={() => void remove(a.id)}>{deleting === a.id ? "…" : "×"}</button>
                        </div>
                    );
                })}
                <div className="pp-foot">Dicek backend tiap harga update — tetap jalan walau terminal tidak dibuka. Notifikasi masuk ke lonceng.</div>
            </div>
        </div>
    );
}
