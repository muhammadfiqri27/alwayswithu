import { useEffect, useMemo, useState } from "react";
import renderCoinSvg from "../render-coin/RenderCoin";
import {
    notifyBlocked, notifySupported, refreshScreener, saveScreener, toggleNotify, useScreener,
} from "../../screener/screenerStore";
import type { ScreenerSignal } from "../../services/types";
import "../../style/Screener.scss";

const RSI_PRESETS = [60, 65, 70, 75, 80];
const PUMP_PRESETS = [2, 3, 5];

const pct = (f: number | null) => (f === null ? "–" : `${f >= 0 ? "+" : "−"}${Math.abs(f * 100).toFixed(1)}%`);
const rsiTxt = (v: number | null) => (v === null ? "–" : String(Math.round(v)));

function priceTxt(v: number): string {
    const a = Math.abs(v);
    return a >= 100 ? v.toFixed(2) : a >= 1 ? v.toFixed(4) : a >= 0.01 ? v.toFixed(5) : v.toPrecision(4);
}

function ago(ts: number, now: number): string {
    const m = Math.max(0, Math.round((now - ts) / 60_000));
    if (m < 1) return "baru saja";
    if (m < 60) return `${m}m lalu`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h}j ${m % 60}m lalu` : `${Math.floor(h / 24)}h lalu`;
}

/** Number field that only saves a valid value on blur / Enter; anything else snaps back. */
function NumberSetting({ label, value, min, max, step, suffix, onSave }: {
    label: string; value: number; min: number; max: number; step: number; suffix?: string; onSave: (v: number) => void;
}) {
    const [draft, setDraft] = useState<string | null>(null);
    const commit = () => {
        if (draft === null) return;
        const v = Number(draft.replace(",", "."));
        setDraft(null);
        if (Number.isFinite(v) && v >= min && v <= max && v !== value) onSave(v);
    };
    return (
        <label className="scr-num">
            <span>{label}</span>
            <span className="scr-num-box">
                <input inputMode="decimal" value={draft ?? String(value)} aria-label={label}
                       onChange={(e) => setDraft(e.target.value)} onBlur={commit}
                       onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                       min={min} max={max} step={step} />
                {suffix && <small>{suffix}</small>}
            </span>
        </label>
    );
}

function Row({ s, now }: { s: ScreenerSignal; now: number }) {
    return (
        <li className={`scr-item ${s.kind}`}>
            <div className="scr-coin">{renderCoinSvg(s.sym, 24)}</div>
            <div className="scr-body">
                <div className="scr-row1">
                    <span className="scr-sym">{s.sym}</span>
                    <span className={`scr-badge ${s.kind}`}>{s.kind === "pump" ? `🚀 ${pct(s.rise15)} / 15m` : "🔥 RSI"}</span>
                    {s.live && <span className="scr-live-tag" title="Terdeteksi live oleh dashboard ini (cek tiap 10 detik)">⚡ live</span>}
                    <span className="scr-time">{ago(s.ts, now)}</span>
                </div>
                <div className="scr-row2">
                    <span className={(s.rsi15 ?? 0) >= 70 ? "hot" : ""}>RSI 15m {rsiTxt(s.rsi15)}</span>
                    <span className={(s.rsi1h ?? 0) >= 70 ? "hot" : ""}>1H {rsiTxt(s.rsi1h)}</span>
                    {s.chg1h !== null && <span>1j {pct(s.chg1h)}</span>}
                    <span>24j {pct(s.chg24)}</span>
                    <span className="scr-px">{priceTxt(s.price)}</span>
                    <a href={`https://www.okx.com/trade-swap/${s.sym.toLowerCase()}-usdt-swap`} target="_blank" rel="noopener noreferrer"
                       title={`Buka ${s.sym} di OKX`}>OKX ↗</a>
                </div>
            </div>
        </li>
    );
}

/**
 * Terminal card for the short screener: settings shared with the bot's /screener (on/off, RSI, pump %) and the
 * latest alerts. The scan runs on the Worker every 5 minutes; this card never talks to OKX directly.
 */
export default function ScreenerCard() {
    const { data, error, saving, saveError, notify, live, liveStatus } = useScreener();
    // "x menit lalu" labels move along without refetching.
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), 5_000);
        return () => window.clearInterval(id);
    }, []);
    const s = data?.settings;
    // Live finds first in time order with the cron's; a cron pump of a coin the live check already caught
    // (within 30 minutes) is the same move and is listed once.
    const list = useMemo(() => {
        const feed = (data?.feed ?? []).filter((x) => !(x.kind === "pump" && live.some((l) => l.sym === x.sym && Math.abs(l.ts - x.ts) < 30 * 60_000)));
        return [...live, ...feed].sort((a, b) => b.ts - a.ts);
    }, [data, live]);
    const liveLine = !s?.on ? null
        : liveStatus.error ? `⚡ Live: gagal baca harga (${liveStatus.error}), dicoba lagi tiap 10 detik`
        : liveStatus.at ? `⚡ Live tiap 10 detik · ${liveStatus.coins} koin · ${liveStatus.source === "okx" ? "langsung dari OKX" : "lewat Worker"} · cek ${Math.max(0, Math.round((now - liveStatus.at) / 1000))} dtk lalu`
        : "⚡ Live: menyiapkan…";
    const lim = data?.limits ?? { rsiMin: 50, rsiMax: 90, pumpMin: 1, pumpMax: 20 };
    const scan = data?.at ? `scan ${ago(data.at, Math.max(now, data.at))}` : "belum ada scan";

    return (
        <section className="card scr-card" aria-labelledby="scr-title">
            <div className="card-header">
                <span className="card-title" id="scr-title">Screener short</span>
                <span className="scr-head-right">
                    {s && <span className={`scr-status ${s.on ? "on" : "off"}`}>{s.on ? "nyala" : "mati"}</span>}
                    <button type="button" className="pc-chip" onClick={() => void refreshScreener()} title="Muat ulang">↻</button>
                </span>
            </div>
            <p className="scr-sub">
                Koin perpetual USDT (volume 24j ≥ $5 jt) yang naik tajam dalam 15 menit atau RSI 15m/1H overbought. Selama dashboard terbuka, pump dicek tiap 10 detik; Worker juga cek tiap 5 menit dan kirim ke Telegram. Bukan sinyal entry.
            </p>

            {!data && !error && <div className="scr-empty">Memuat…</div>}
            {error && <div className="pc-error" role="alert">Screener belum bisa dimuat: {error}</div>}

            {s && (
                <>
                    <div className="scr-settings" aria-busy={saving}>
                        <button type="button" className={`scr-toggle ${s.on ? "on" : ""}`} aria-pressed={s.on}
                                disabled={saving || !data?.synced} onClick={() => void saveScreener({ on: !s.on })}>
                            {s.on ? "⏸ Matikan" : "▶ Nyalakan"}
                        </button>
                        <div className="scr-field">
                            <NumberSetting label="RSI ≥" value={s.rsi} min={lim.rsiMin} max={lim.rsiMax} step={1}
                                           onSave={(v) => void saveScreener({ rsi: Math.round(v) })} />
                            <div className="pc-presets" role="group" aria-label="Preset RSI">
                                {RSI_PRESETS.map((v) => (
                                    <button key={v} type="button" className={s.rsi === v ? "active" : ""} aria-pressed={s.rsi === v}
                                            disabled={saving} onClick={() => void saveScreener({ rsi: v })}>{v}</button>
                                ))}
                            </div>
                        </div>
                        <div className="scr-field">
                            <NumberSetting label="Pump 15m ≥" value={s.pump} min={lim.pumpMin} max={lim.pumpMax} step={0.5} suffix="%"
                                           onSave={(v) => void saveScreener({ pump: Math.round(v * 10) / 10 })} />
                            <div className="pc-presets" role="group" aria-label="Preset pump">
                                {PUMP_PRESETS.map((v) => (
                                    <button key={v} type="button" className={s.pump === v ? "active" : ""} aria-pressed={s.pump === v}
                                            disabled={saving} onClick={() => void saveScreener({ pump: v })}>{v}%</button>
                                ))}
                            </div>
                        </div>
                    </div>
                    <div className="scr-meta">
                        <span>{saving ? "Menyimpan…" : data?.synced ? `Sama dengan /screener di Telegram · ${scan}` : "ALLOWED_USER_IDS belum diisi di Worker: setting tidak tersimpan"}</span>
                        {notifySupported() && (
                            <button type="button" className={`scr-notify ${notify ? "on" : ""}`} onClick={() => void toggleNotify()}
                                    disabled={!notify && notifyBlocked()}
                                    title={notifyBlocked() ? "Notifikasi diblokir di pengaturan browser" : "Notifikasi browser saat dashboard terbuka"}>
                                {notify ? "🔔 Notif browser nyala" : notifyBlocked() ? "🔕 Notif diblokir" : "🔕 Nyalakan notif browser"}
                            </button>
                        )}
                    </div>
                    {saveError && <div className="pc-error" role="alert">Gagal menyimpan: {saveError}</div>}
                    {liveLine && <div className={`scr-live ${liveStatus.error ? "err" : ""}`}>{liveLine}</div>}

                    {list.length > 0 ? (
                        <ul className="scr-list">{list.map((x) => <Row key={`${x.live ? "l" : "c"}-${x.ts}-${x.sym}-${x.kind}`} s={x} now={now} />)}</ul>
                    ) : (
                        <div className="scr-empty">{s.on ? "Belum ada alert dalam 24 jam terakhir." : "Screener mati. Nyalakan buat mulai dapat alert."}</div>
                    )}
                </>
            )}
        </section>
    );
}
