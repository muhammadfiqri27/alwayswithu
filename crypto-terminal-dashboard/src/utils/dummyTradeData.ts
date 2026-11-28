// Generator data dummy buat testing tampilan PnL Calendar — BUKAN data
// trading beneran. Ini cuma dipicu manual lewat tombol "🎲 Dummy" di header
// PnL Calendar, dan efeknya cuma di state LOKAL komponen itu (nggak nulis ke
// Redux/backend/DB/OKX sama sekali). Toggle tombolnya lagi buat balik ke data
// asli, atau reload halaman.
//
// Shape tiap item sengaja niru field yang dikembalikan OKX positions-history
// (lihat OkxMapper.parsePositionsHistory di backend) supaya konsumennya
// (PnlCalendar, dan PortfolioOverview kalau kebetulan ikut baca sumber yang
// sama) nggak perlu tau ini data dummy.

const INSTRUMENTS = ["BTC-USDT-SWAP", "ETH-USDT-SWAP", "SOL-USDT-SWAP", "HYPE-USDT-SWAP"];

const randRange = (min: number, max: number) => Math.random() * (max - min) + min;
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

/**
 * Bikin trade dummy satu per tanggal di bulan Agustus tahun yang dikasih.
 * Default-nya isi satu bulan penuh (31 hari) dengan 2 loss — tapi bisa
 * dibatasi cuma sampai tanggal tertentu (`days`) dan jumlah loss-nya
 * (`lossCount`) diatur manual, misalnya buat nggak bikin trade dummy di
 * tanggal yang belum kejadian (kalau baru tanggal 17, ya isi 17 aja).
 * Besaran tiap trade random tapi nggak pernah lebih dari $100.
 */
export function generateDummyAugustTrades(
    year: number,
    options?: { days?: number; lossCount?: number }
): any[] {
    const AUGUST = 7; // 0-indexed month
    const daysInAugustFull = new Date(year, AUGUST + 1, 0).getDate(); // 31

    const days = Math.max(0, Math.min(options?.days ?? daysInAugustFull, daysInAugustFull));
    const lossCount = Math.max(0, Math.min(options?.lossCount ?? 2, days));

    // Pilih `lossCount` tanggal acak (distinct, dalam rentang `days`) buat
    // jadi loss, sisanya win.
    const lossDayIdx = new Set<number>();
    while (lossDayIdx.size < lossCount) {
        lossDayIdx.add(Math.floor(Math.random() * days));
    }

    const trades: any[] = [];

    for (let dayIdx = 0; dayIdx < days; dayIdx++) {
        const day = dayIdx + 1;
        const isLoss = lossDayIdx.has(dayIdx);

        // Nggak pernah lebih dari $100 (profit maupun rugi), minimal $1 biar
        // nggak ada trade "$0.00" yang aneh di kalender.
        const magnitude = randRange(1, 100);
        const realizedPnl = isLoss ? -magnitude : magnitude;
        const fee = -randRange(0.05, 1.2); // OKX convention: fee tercatat negatif (biaya)

        const openHour = Math.floor(randRange(0, 20));
        const closeHour = Math.min(23, openHour + Math.floor(randRange(1, 4)));
        const cTime = new Date(year, AUGUST, day, openHour, Math.floor(randRange(0, 60)), 0).getTime();
        const uTime = new Date(year, AUGUST, day, closeHour, Math.floor(randRange(0, 60)), 0).getTime();

        const openAvgPx = randRange(20, 70000);
        const closeAvgPx = openAvgPx * (1 + (isLoss ? -1 : 1) * randRange(0.002, 0.03));

        trades.push({
            posId: `dummy-aug-${year}-${day}`,
            instId: pick(INSTRUMENTS),
            direction: pick(["long", "short"]),
            openAvgPx: openAvgPx.toFixed(2),
            closeAvgPx: closeAvgPx.toFixed(2),
            realizedPnl: realizedPnl.toFixed(2),
            pnl: realizedPnl.toFixed(2),
            pnlRatio: (realizedPnl / Math.max(openAvgPx, 1)).toFixed(4),
            fee: fee.toFixed(2),
            fundingFee: "0",
            lever: "10",
            cTime: String(cTime),
            uTime: String(uTime),
            status: "CLOSED",
        });
    }

    return trades;
}
