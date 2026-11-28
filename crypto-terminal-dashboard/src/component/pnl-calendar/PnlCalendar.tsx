import { useMemo, useState } from "react";
import { useCountedClosedPositions } from "../../hooks/useIgnoredTrades";
import { generateDummyAugustTrades } from "../../utils/dummyTradeData";
import "../../style/PnlCalendar.scss";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_LABELS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

const pad2 = (n: number) => String(n).padStart(2, "0");
const dateKey = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

// Opacity dipakai rata buat semua cell profit/loss di grid — sama persis
// sama swatch legend, biar konsisten (lihat .pnlcal-swatch.profit/.loss di
// PnlCalendar.scss).
const CELL_ALPHA = 0.55;

const hexToRgba = (hex: string, alpha: number) => {
    const clean = hex.replace("#", "").trim();
    if (clean.length < 6) return `rgba(0, 192, 118, ${alpha})`;
    const bigint = parseInt(clean, 16);
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

interface DayAgg {
    pnl: number;
    count: number;
}

function PnlCalendar() {
    // Ignored trades ("abaikan trade ini") are left out of the calendar too.
    const closedPositionsHistory = useCountedClosedPositions();
    const [viewDate, setViewDate] = useState(() => new Date());

    // TESTING ONLY — override lokal (bukan Redux) buat preview kalender penuh
    // sebulan pakai data dummy: 29 profit, 2 loss, random tapi nggak pernah
    // lebih dari $100. Sengaja disimpan sebagai state KOMPONEN INI SENDIRI
    // (bukan di-dispatch ke store global) supaya nggak ketimpa/kesenggol
    // fetch atau STOMP update lain di aplikasi, dan supaya nyala/matinya
    // instan tanpa gantung ke re-render bagian lain.
    const [demoTrades, setDemoTrades] = useState<any[] | null>(null);
    const sourceTrades = demoTrades ?? closedPositionsHistory;

    // Warna ikut CSS theme var (bukan hex hardcoded) — konsisten sama pola di
    // PortfolioOverview, biar otomatis nyambung kalau palet warna app diganti.
    const rootStyles = typeof window !== "undefined" ? getComputedStyle(document.documentElement) : null;
    const themeGreen = rootStyles?.getPropertyValue("--green").trim() || "#00c076";
    const themeRed = rootStyles?.getPropertyValue("--red").trim() || "#f5384e";

    // Fullscreen/detail popup — sama polanya kaya EquityHistoryChart: chart/grid
    // kecil di card tetep ada, klik dia (atau tombol "⤢") buka versi lebih
    // gede dari kalender yang sama, biar tanggal & angka PnL lebih kebaca.
    const [showDetail, setShowDetail] = useState(false);

    // Agregasi PnL realized per tanggal (local date, dari seluruh riwayat yang
    // ke-fetch, atau dari `demoTrades` kalau lagi mode dummy). Semua hari
    // profit dikasih satu warna hijau flat yang sama (begitu juga loss dengan
    // merah) — nggak ada gradasi tua/muda berdasarkan besar kecilnya PnL,
    // cukup nunjukin profit-or-loss aja per hari.
    const dailyMap = useMemo(() => {
        const map: Record<string, DayAgg> = {};

        (sourceTrades || []).forEach((t: any) => {
            const closeTs = parseInt(t?.uTime || t?.cTime || "0", 10);
            if (!closeTs) return;
            const pnl = parseFloat(t?.realizedPnl || t?.pnl || "0") || 0;
            const d = new Date(closeTs);
            const key = dateKey(d.getFullYear(), d.getMonth(), d.getDate());
            const existing = map[key] || { pnl: 0, count: 0 };
            existing.pnl += pnl;
            existing.count += 1;
            map[key] = existing;
        });

        return map;
    }, [sourceTrades]);

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const todayKey = dateKey(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);

    const monthTotal = Object.entries(dailyMap)
        .filter(([key]) => key.startsWith(`${year}-${pad2(month + 1)}`))
        .reduce((sum, [, agg]) => sum + agg.pnl, 0);

    const goPrevMonth = () => setViewDate(new Date(year, month - 1, 1));
    const goNextMonth = () => setViewDate(new Date(year, month + 1, 1));
    const goToday = () => setViewDate(new Date());

    // TESTING ONLY — toggle: sekali klik isi trade dummy Agustus (dan pindah
    // tampilan ke Agustus tahun berjalan biar langsung kelihatan meskipun
    // lagi lihat bulan lain), klik lagi buat balik ke data asli.
    //
    // Cuma diisi sampai TANGGAL HARI INI — jangan bikin trade dummy di
    // tanggal yang belum kejadian. 0 loss dulu karena baru separuh bulan
    // jalan; kalau bulannya udah lewat, baru diisi penuh sebulan dengan 2 loss.
    const toggleDummyData = () => {
        if (demoTrades) {
            setDemoTrades(null);
            return;
        }
        const now = new Date();
        const daysInAugust = new Date(year, 8, 0).getDate(); // 31
        const isCurrentAugust = now.getFullYear() === year && now.getMonth() === 7;
        const daysToFill = isCurrentAugust ? now.getDate() : daysInAugust;
        const lossCount = isCurrentAugust ? 0 : 2;
        setDemoTrades(generateDummyAugustTrades(year, { days: daysToFill, lossCount }));
        setViewDate(new Date(year, 7, 1));
    };

    // Header total dipakai dua kali (card kecil + modal detail) — dibikin
    // fragment sekali biar nggak dobel logic format angka.
    const totalBadge = (
        <span className={`pnlcal-total ${monthTotal >= 0 ? "g" : "r"}`}>
            {monthTotal >= 0 ? "+" : "-"}$
            {Math.abs(monthTotal).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
    );

    // Nav (prev/bulan/next) sama persis di card kecil & modal detail — cukup
    // satu render function, keduanya pakai `viewDate` state yang sama.
    const renderNav = () => (
        <div className="pnlcal-nav">
            <button type="button" className="pnlcal-nav-btn" onClick={goPrevMonth} aria-label="Bulan sebelumnya">
                &#8249;
            </button>
            <button type="button" className="pnlcal-month-btn" onClick={goToday}>
                {MONTH_LABELS[month]} {year}
            </button>
            <button type="button" className="pnlcal-nav-btn" onClick={goNextMonth} aria-label="Bulan berikutnya">
                &#8250;
            </button>
        </div>
    );

    // Weekdays + grid — `big` cuma nambah modifier class buat modal detail
    // (font/gap lebih gede), datanya identik dengan versi compact.
    const renderGrid = (big: boolean) => (
        <>
            <div className="pnlcal-weekdays">
                {WEEKDAY_LABELS.map(w => (
                    <span key={w} className="pnlcal-weekday">{w}</span>
                ))}
            </div>

            <div className={`pnlcal-grid${big ? " big" : ""}`}>
                {cells.map((d, idx) => {
                    if (d === null) return <div key={`blank-${idx}`} className="pnlcal-cell empty" />;

                    const key = dateKey(year, month, d);
                    const agg = dailyMap[key];
                    const isToday = key === todayKey;

                    // Flat 0.55 alpha buat semua hari profit/loss (sama kaya
                    // swatch di legend) — sengaja nggak discale by magnitude,
                    // biar nggak ada beda "hijau muda vs tua".
                    let bg: string | undefined;
                    let cls = "pnlcal-cell";
                    if (agg) {
                        bg = hexToRgba(agg.pnl >= 0 ? themeGreen : themeRed, CELL_ALPHA);
                        cls += agg.pnl >= 0 ? " has-profit" : " has-loss";
                    }

                    return (
                        <div
                            key={key}
                            className={`${cls}${isToday ? " today" : ""}`}
                            style={bg ? { backgroundColor: bg } : undefined}
                            title={
                                agg
                                    ? `${key} · ${agg.count} trade${agg.count === 1 ? "" : "s"} · ${agg.pnl >= 0 ? "+" : "-"}$${Math.abs(agg.pnl).toFixed(2)}`
                                    : key
                            }
                        >
                            <span className="pnlcal-daynum">{d}</span>
                            {agg && (
                                <span className={`pnlcal-daypnl ${agg.pnl >= 0 ? "g" : "r"}`}>
                                    {agg.pnl >= 0 ? "+" : "-"}${Math.abs(agg.pnl).toFixed(agg.pnl >= 100 || agg.pnl <= -100 ? 0 : 2)}
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
        </>
    );

    const renderLegend = () => (
        <div className="pnlcal-legend">
            <span className="pnlcal-legend-item">
                <span className="pnlcal-swatch profit" /> Profit
            </span>
            <span className="pnlcal-legend-item">
                <span className="pnlcal-swatch loss" /> Loss
            </span>
            <span className="pnlcal-legend-item">
                <span className="pnlcal-swatch empty" /> No trades
            </span>
        </div>
    );

    return (
        <div className="pnl-calendar-card">
            <div className="pnlcal-header">
                <span className="pnlcal-title">PnL Calendar</span>
                <div className="pnlcal-header-right">
                    {totalBadge}
                    <button
                        type="button"
                        className={`pnlcal-dummy-btn${demoTrades ? " active" : ""}`}
                        onClick={toggleDummyData}
                        title={
                            demoTrades
                                ? "Matikan data dummy, balik ke data asli"
                                : "Isi data dummy Agustus (testing tampilan doang, nggak nyentuh data asli)"
                        }
                        aria-label="Toggle data dummy Agustus"
                    >
                        🎲 {demoTrades ? "Dummy ON" : "Dummy"}
                    </button>
                    <button
                        type="button"
                        className="pnlcal-detail-btn"
                        onClick={() => setShowDetail(true)}
                        title="Lihat detail kalender"
                        aria-label="Lihat detail kalender"
                    >
                        ⤢
                    </button>
                </div>
            </div>

            {renderNav()}

            <div
                className="pnlcal-body pnlcal-clickable"
                onClick={() => setShowDetail(true)}
                role="button"
                tabIndex={0}
                title="Klik untuk lihat detail"
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setShowDetail(true);
                }}
            >
                {renderGrid(false)}
            </div>

            {renderLegend()}

            {showDetail && (
                <div className="pnlcal-detail-backdrop" onClick={() => setShowDetail(false)}>
                    <div className="pnlcal-detail-modal" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            className="pnlcal-detail-close"
                            onClick={() => setShowDetail(false)}
                            aria-label="Tutup"
                        >
                            ✕
                        </button>

                        <div className="pnlcal-detail-header">
                            <span className="pnlcal-detail-title">PnL Calendar — Detail</span>
                            {totalBadge}
                        </div>

                        {renderNav()}
                        {renderGrid(true)}
                        {renderLegend()}
                    </div>
                </div>
            )}
        </div>
    );
}

export default PnlCalendar;
