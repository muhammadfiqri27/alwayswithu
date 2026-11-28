import { useEffect, useMemo, useState, type ReactNode } from "react";
import { journalApi } from "../../services/journalApi";
import type { JournalFilters, PlanLabel, PlanSummary, PlanTradeRow, PlanVsActual } from "../../services/journalTypes";
import { fmtDateTime, fmtDuration, fmtNum, fmtPrice, fmtUsd } from "./journalFormat";
import "../../style/PlanVsActual.scss";

/** While the backend is still replaying trades (pending > 0), ask again after this long. */
const POLL_MS = 1500;
/** Rows shown before "Tampilkan semua". */
const PAGE = 25;

interface LabelInfo {
    icon: string;
    name: string;
    hint: string;
    tone: "ok" | "early" | "miss" | "wide" | "luck" | "neutral";
}

/** Order here = order of the label filter. */
const LABELS: Record<PlanLabel, LabelInfo> = {
    MISSED_TP: { icon: "💔", name: "Bener tapi nggak TP", hint: "TP kena duluan, tapi ditutup di bawah TP", tone: "miss" },
    EARLY_EXIT: { icon: "⏩", name: "Keluar kecepetan", hint: "Ditutup sebelum TP, harga lalu nyentuh TP", tone: "early" },
    WIDE_LOSS: { icon: "🔻", name: "Rugi melebar", hint: "SL kena, rugi lebih dari 1R", tone: "wide" },
    LUCKY_HOLD: { icon: "⚠️", name: "Selamat karena hold", hint: "SL kena duluan, ditahan dan hasilnya lebih baik. Hoki, bukan disiplin", tone: "luck" },
    PAST_TP: { icon: "➕", name: "Lewat TP", hint: "TP kena, ditahan lebih jauh", tone: "luck" },
    EARLY_CUT: { icon: "✂️", name: "Cut sebelum SL", hint: "Ditutup sebelum SL, harga lalu nyentuh SL", tone: "neutral" },
    MANUAL_EXIT: { icon: "✋", name: "Tutup manual", hint: "Ditutup sebelum SL/TP, dan dua-duanya nggak kesentuh", tone: "neutral" },
    ON_PLAN: { icon: "✅", name: "Sesuai rencana", hint: "Ditutup di SL atau TP", tone: "ok" },
};

const fmtR = (v: number | null | undefined, sign = true) =>
    v === null || v === undefined ? "—" : `${sign && v > 0 ? "+" : ""}${v.toFixed(1)}R`;
const fmtAvg = (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}R`);
const fmtWin = (v: number | null) => (v === null ? "—" : `${fmtNum(v, 0)}%`);
const fmtRatio = (v: number | null) => (v === null ? "—" : `1 : ${v.toFixed(2)}`);
const fmtPf = (v: number | null) => (v === null ? "—" : v.toFixed(2));
const tone = (v: number | null | undefined) => (v === null || v === undefined || v === 0 ? "" : v > 0 ? "pos" : "neg");

interface Props {
    filters: JournalFilters;
    /** Bumped by the page after a journal change, to refetch. */
    reloadNonce: number;
    /** Opens the trade list, where SL/TP can be filled in. */
    onShowTrades: () => void;
}

/**
 * "Rencana vs Aktual" tab of the Journal: what closed trades returned versus
 * what they would have returned had they been closed at their planned SL/TP.
 * Data comes from porto-tracker `/api/trade-journal/plan-vs-actual`, which
 * replays each trade against OKX candles.
 */
function PlanVsActualView({ filters, reloadNonce, onShowTrades }: Props) {
    const key = JSON.stringify({ filters, reloadNonce });
    const [poll, setPoll] = useState(0);
    const [state, setState] = useState<{ key: string; data: PlanVsActual | null; error: string | null }>(
        { key: "", data: null, error: null });

    useEffect(() => {
        let cancelled = false;
        journalApi.getPlanVsActual(filters)
            .then((data) => !cancelled && setState({ key, data, error: null }))
            .catch((e: unknown) => !cancelled && setState((prev) => ({
                key,
                data: prev.key === key ? prev.data : null,
                error: e instanceof Error ? e.message : "Gagal memuat Rencana vs Aktual.",
            })));
        return () => {
            cancelled = true;
        };
        // `key` encodes filters + reloadNonce; `poll` re-asks while trades are pending.
    }, [filters, key, poll]);

    const fresh = state.key === key;
    const data = fresh ? state.data : null;
    const pending = data?.pending ?? 0;

    useEffect(() => {
        if (!fresh || pending === 0 || state.error) return;
        const t = setTimeout(() => setPoll((n) => n + 1), POLL_MS);
        return () => clearTimeout(t);
    }, [fresh, pending, state]);

    const [labelFilter, setLabelFilter] = useState<PlanLabel | "">("");
    const [showAll, setShowAll] = useState(false);

    const rows = useMemo(
        () => (data?.trades ?? []).filter((t) => !labelFilter || t.label === labelFilter),
        [data, labelFilter]);

    if (!fresh) return <div className="j-empty">Memuat Rencana vs Aktual…</div>;
    if (state.error && !data) {
        return <div className="j-alert" role="alert">{state.error}</div>;
    }
    if (!data) return null;

    const skippedTotal = data.skipped.noPlan + data.skipped.invalidLevels + data.skipped.noData;
    const evaluated = data.actual.trades;
    const leaking = data.leakR > 0;
    const topLeaks = data.categories.filter((c) => c.leakR > 0).slice(0, 2);
    const maxAbsLeak = Math.max(0.0001, ...data.categories.map((c) => Math.abs(c.leakR)));
    const visible = showAll ? rows : rows.slice(0, PAGE);

    return (
        <div className="pva">
            <p className="pva-intro">
                Hasil kalau lu disiplin ikutin SL &amp; TP rencana, dibandingin sama hasil asli.
                Semua dihitung dalam R (1R = rugi kalau kena SL), sebelum fee.
            </p>

            {data.skipped.noPlan > 0 && (
                <div className="j-banner" role="status">
                    <span>⚠ <b>{data.skipped.noPlan}</b> trade belum punya SL/TP rencana, jadi belum ikut dinilai.</span>
                    <button type="button" className="j-btn xs" onClick={onShowTrades}>Lengkapi di Daftar trade</button>
                </div>
            )}

            {pending > 0 && (
                <div className="pva-pending" role="status">
                    <span className="pva-spinner" aria-hidden="true" />
                    Ngambil data harga dari OKX… {pending} trade lagi
                </div>
            )}

            {evaluated === 0 ? (
                pending === 0 && (
                    <div className="j-empty">
                        Belum ada trade closed dengan SL &amp; TP rencana di filter ini.
                        {skippedTotal > 0 && " Lengkapi SL/TP di Daftar trade supaya bisa dinilai."}
                    </div>
                )
            ) : (
                <>
                    <div className="pva-cmp">
                        <CompareTile label="Win rate" actual={fmtWin(data.actual.winRate)} plan={fmtWin(data.plan.winRate)}
                                     sub={`${data.actual.wins} dari ${evaluated} menang · rencana ${data.plan.wins} dari ${evaluated}`} />
                        <CompareTile label="R:R rata-rata" actual={fmtRatio(data.actual.rewardRisk)} plan={fmtRatio(data.plan.rewardRisk)}
                                     actualTone={worse(data.actual.rewardRisk, data.plan.rewardRisk)}
                                     sub={`Rata-rata menang ${fmtAvg(data.actual.avgWinR)} · kalah ${fmtAvg(data.actual.avgLossR)}`} />
                        <CompareTile label="Profit factor" actual={fmtPf(data.actual.profitFactor)} plan={fmtPf(data.plan.profitFactor)}
                                     actualTone={pfTone(data.actual)} sub="Di atas 1 = untung" />
                        <CompareTile label="Total hasil" actual={fmtR(data.actual.totalR)} plan={fmtR(data.plan.totalR)}
                                     actualTone={tone(data.actual.totalR)} planTone={tone(data.plan.totalR)}
                                     sub={<><span className={tone(data.actual.totalUsd)}>{fmtUsd(data.actual.totalUsd, { sign: true })}</span>
                                         {" vs "}<span className={tone(data.plan.totalUsd)}>{fmtUsd(data.plan.totalUsd, { sign: true })}</span></>} />
                    </div>

                    <div className={`pva-leak ${leaking ? "bad" : "good"}`}>
                        <div className="pva-leak-big">{leaking ? `−${data.leakR.toFixed(1)}R` : `+${Math.abs(data.leakR).toFixed(1)}R`}</div>
                        <p>
                            {leaking
                                ? <b>Bocor karena eksekusi: {fmtUsd(data.leakUsd)} dari {evaluated} trade.</b>
                                : <b>Eksekusi lu {data.leakR === 0 ? "sama persis dengan" : "lebih baik dari"} rencana di {evaluated} trade ini.</b>}
                            <br />
                            <small>
                                {leaking && topLeaks.length > 0
                                    ? `Paling besar dari ${topLeaks.map((c) => `"${LABELS[c.label].name}" (${c.leakR.toFixed(1)}R)`).join(" dan ")}.`
                                    : "Pertahankan: pasang SL & TP waktu entry dan biarin exchange yang nutup."}
                            </small>
                        </p>
                    </div>

                    <div className="pva-grid">
                        <section className="card pva-cats" aria-labelledby="pva-cats-title">
                            <div className="card-header"><span className="card-title" id="pva-cats-title">Kebocoran per kategori</span></div>
                            <ul>
                                {data.categories.map((c) => {
                                    const info = LABELS[c.label];
                                    return (
                                        <li key={c.label} className={`pva-cat ${info.tone}`}>
                                            <span className="pva-cat-icon" aria-hidden="true">{info.icon}</span>
                                            <div className="pva-cat-name">
                                                {info.name}
                                                <small>{c.count} trade · {info.hint}</small>
                                            </div>
                                            <div className={`pva-cat-val ${c.leakR > 0 ? "neg" : c.leakR < 0 ? (c.label === "LUCKY_HOLD" ? "gold" : "pos") : ""}`}>
                                                {c.leakR === 0 ? "0R" : `${c.leakR > 0 ? "−" : "+"}${Math.abs(c.leakR).toFixed(1)}R`}
                                                <small>{c.leakR === 0 ? "—" : c.label === "LUCKY_HOLD" ? "hoki, bukan disiplin" : fmtUsd(-c.leakUsd, { sign: true })}</small>
                                            </div>
                                            <div className="pva-bar" aria-hidden="true">
                                                <i style={{ width: `${Math.max(2, (Math.abs(c.leakR) / maxAbsLeak) * 100)}%` }} />
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                            <p className="pva-hint">
                                Kalau SL dan TP kesentuh di candle yang sama, dihitung kena SL (konservatif). Data harga: candle OKX sejak entry
                                sampai beberapa jam/hari setelah exit.
                                {(data.skipped.invalidLevels > 0 || data.skipped.noData > 0) && (
                                    <> Nggak dinilai: {data.skipped.invalidLevels > 0 && `${data.skipped.invalidLevels} SL/TP terbalik`}
                                        {data.skipped.invalidLevels > 0 && data.skipped.noData > 0 && ", "}
                                        {data.skipped.noData > 0 && `${data.skipped.noData} tanpa data harga`}.</>
                                )}
                            </p>
                        </section>

                        <section className="card pva-table-card" aria-labelledby="pva-table-title">
                            <div className="card-header">
                                <span className="card-title" id="pva-table-title">Per trade</span>
                                <select value={labelFilter} onChange={(e) => { setLabelFilter(e.target.value as PlanLabel | ""); setShowAll(false); }}
                                        aria-label="Filter label" className="pva-select">
                                    <option value="">Semua label</option>
                                    {(Object.keys(LABELS) as PlanLabel[])
                                        .filter((l) => data.categories.some((c) => c.label === l))
                                        .map((l) => <option key={l} value={l}>{LABELS[l].name}</option>)}
                                </select>
                            </div>
                            <div className="pva-table-wrap">
                                <table className="pva-table">
                                    <thead>
                                        <tr>
                                            <th>Tanggal</th><th>Pair</th><th>Arah</th>
                                            <th className="r">Entry</th><th className="r">SL rencana</th><th className="r">TP rencana</th>
                                            <th>Kena duluan</th>
                                            <th className="r">Rencana</th><th className="r">Aktual</th><th className="r">Selisih</th>
                                            <th>Label</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visible.map((t) => <TradeRow key={t.id} t={t} />)}
                                    </tbody>
                                </table>
                            </div>
                            <div className="pva-tfoot">
                                <span>Menampilkan {visible.length} dari {rows.length} trade · urut terbaru</span>
                                {rows.length > PAGE && (
                                    <button type="button" className="j-link" onClick={() => setShowAll((v) => !v)}>
                                        {showAll ? "Tampilkan lebih sedikit" : "Tampilkan semua"}
                                    </button>
                                )}
                            </div>
                        </section>
                    </div>
                </>
            )}
        </div>
    );
}

/** "neg" when the actual figure is worse than the plan's. */
function worse(actual: number | null, plan: number | null): string {
    return actual !== null && plan !== null && actual < plan ? "neg" : "";
}

function pfTone(s: PlanSummary): string {
    return s.profitFactor === null ? "" : s.profitFactor < 1 ? "neg" : "pos";
}

function CompareTile({ label, actual, plan, sub, actualTone = "", planTone = "" }: {
    label: string; actual: string; plan: string; sub: ReactNode; actualTone?: string; planTone?: string;
}) {
    return (
        <div className="j-kpi pva-tile">
            <div className="j-kpi-label">{label}</div>
            <div className="pva-pair">
                <div><small>Aktual</small><b className={actualTone}>{actual}</b></div>
                <div className="plan"><small>Ikut rencana</small><b className={planTone}>{plan}</b></div>
            </div>
            <div className="pva-tile-sub">{sub}</div>
        </div>
    );
}

function TradeRow({ t }: { t: PlanTradeRow }) {
    const info = LABELS[t.label];
    const sinceEntry = t.hitAt ? Math.max(0, Math.round((Date.parse(t.hitAt) - Date.parse(t.openedAt)) / 60_000)) : null;
    return (
        <tr>
            <td>{fmtDateTime(t.openedAt)}</td>
            <td>{t.symbol.replace(/-USDT(-SWAP)?$/, "")}</td>
            <td><span className={`j-side ${t.side.toLowerCase()}`}>{t.side === "LONG" ? "Long" : "Short"}</span></td>
            <td className="r">{fmtPrice(t.entryPrice)}</td>
            <td className="r">{fmtPrice(t.stopLoss)}</td>
            <td className="r">{fmtPrice(t.takeProfit)}</td>
            <td>
                {t.firstHit ? (
                    <span className={`pva-hit ${t.firstHit.toLowerCase()}`}
                          title={t.ambiguous ? "SL dan TP kesentuh di candle yang sama, dihitung SL" : `Candle ${t.bar}`}>
                        {t.firstHit}{t.ambiguous ? " ≈" : ""} · {t.hitPhase === "AFTER" ? "setelah tutup" : fmtDuration(sinceEntry)}
                    </span>
                ) : <span className="pva-hit none">Belum kena</span>}
            </td>
            <td className={`r ${tone(t.planR)}`}>{fmtR(t.planR)}</td>
            <td className={`r ${tone(t.actualR)}`}>{fmtR(t.actualR)}</td>
            <td className={`r ${t.diffR > 0 ? "neg" : t.diffR < 0 ? (t.label === "LUCKY_HOLD" ? "gold" : "pos") : ""}`}>
                {t.diffR === 0 ? "0R" : `${t.diffR > 0 ? "−" : "+"}${Math.abs(t.diffR).toFixed(1)}R`}
            </td>
            <td><span className={`pva-chip ${info.tone}`} title={info.hint}>{info.icon} {info.name}</span></td>
        </tr>
    );
}

export default PlanVsActualView;
