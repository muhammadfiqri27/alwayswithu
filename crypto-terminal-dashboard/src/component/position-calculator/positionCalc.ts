/**
 * Position sizing math for the Calculator tab. Pure functions only, so
 * the numbers can be checked without rendering anything.
 *
 * Two ways to place the stop loss, same max loss either way:
 * - "budget" (budget first): size = multiple × equity, SL distance = risk% ÷ multiple.
 * - "chart"  (technical first): the SL price is already known from the trader's own analysis
 *   (the value is kept as "chart" because it is persisted in localStorage), size = risk budget ÷ SL distance.
 * Take profit is either a price or derived from a target R:R (TP distance = SL distance × R).
 */

import { tierFor, type PositionTier } from "../../utils/okxFees";

export type CalcSide = "LONG" | "SHORT";
export type SlMode = "budget" | "chart";
export type TpMode = "price" | "rr";

export interface CalcInput {
    side: CalcSide;
    equity: number;
    riskPct: number;
    leverage: number;
    entry: number;
    slMode: SlMode;
    /** Position size as a multiple of equity (budget first). */
    multiple: number;
    /** Stop loss price known from the trader's own analysis (technical first). */
    slPrice: number;
    tpMode: TpMode;
    tpPrice: number;
    /** Right-hand side of the target R:R, e.g. 2 for 1 : 2. */
    rr: number;
    /** Fallback maintenance margin rate for the liquidation estimate, e.g. 0.005 (used when no tiers are given). */
    mmr: number;
    /** Fee rates as positive costs (0.0005 = 0.05%). Entry is charged as taker (market), SL as taker, TP as maker. */
    fee?: { entry: number; sl: number; tp: number };
    /** OKX position tiers for this pair: the maintenance margin depends on the position's notional. */
    tiers?: PositionTier[];
}

export interface CalcResult {
    /** Fees paid on the stop-out (entry + SL exit), in USDT. */
    feeSl: number;
    /** Fees paid on the take-profit (entry + TP exit), in USDT. */
    feeTp: number;
    /** Maintenance margin rate actually used (tier for this size, or the fallback). */
    mmr: number;
    /** Highest leverage OKX allows for this size, or null when unknown. */
    maxLever: number | null;
    budget: number;
    notional: number;
    margin: number;
    sl: number;
    tp: number;
    slDist: number;
    tpDist: number;
    rr: number;
    /** Loss on a stop-out including fees (USDT). */
    loss: number;
    /** Gain on the take-profit after fees (USDT). */
    gain: number;
    sizeCoin: number;
    liq: number;
    /** Smallest multiple (budget first) that keeps the SL ahead of liquidation. */
    minMultiple: number;
    problems: string[];
}

export type CalcOutcome = { ok: true; result: CalcResult } | { ok: false; errors: string[] };

const pos = (n: number) => Number.isFinite(n) && n > 0;

export function calcPosition(i: CalcInput): CalcOutcome {
    const errors: string[] = [];
    if (!pos(i.equity)) errors.push("Isi modal (USDT).");
    if (!(pos(i.riskPct) && i.riskPct < 100)) errors.push("Batas rugi harus antara 0 dan 100%.");
    if (!(Number.isFinite(i.leverage) && i.leverage >= 1)) errors.push("Leverage minimal 1x.");
    if (!pos(i.entry)) errors.push("Isi harga entry.");
    if (i.slMode === "budget" && !pos(i.multiple)) errors.push("Isi ukuran posisi (× modal).");
    if (i.slMode === "chart" && !pos(i.slPrice)) errors.push("Isi harga stop loss.");
    if (i.tpMode === "price" && !pos(i.tpPrice)) errors.push("Isi harga take profit, atau pilih target R:R.");
    if (i.tpMode === "rr" && !pos(i.rr)) errors.push("Isi target R:R, mis. 2 untuk 1 : 2.");
    if (errors.length) return { ok: false, errors };

    // s = +1 for short (SL above entry, TP below), -1 for long.
    const s = i.side === "SHORT" ? 1 : -1;
    const risk = i.riskPct / 100;
    const budget = i.equity * risk;
    const fe = i.fee?.entry ?? 0;
    const fs = i.fee?.sl ?? 0;
    const ft = i.fee?.tp ?? 0;

    let slDist: number;
    let sl: number;
    let notional: number;
    if (i.slMode === "budget") {
        notional = i.multiple * i.equity;
        slDist = risk / i.multiple;
        sl = i.entry * (1 + s * slDist);
    } else {
        slDist = (s * (i.slPrice - i.entry)) / i.entry;
        if (!(slDist > 0)) {
            return { ok: false, errors: [i.side === "SHORT" ? "Untuk short, stop loss harus di atas entry." : "Untuk long, stop loss harus di bawah entry."] };
        }
        sl = i.slPrice;
        // Size so that a stop-out, fees included, loses exactly the risk budget.
        notional = budget / (slDist + fe + fs);
    }

    let tpDist: number;
    let tp: number;
    if (i.tpMode === "price") {
        tpDist = (s * (i.entry - i.tpPrice)) / i.entry;
        if (!(tpDist > 0)) {
            return { ok: false, errors: [i.side === "SHORT" ? "Untuk short, take profit harus di bawah entry." : "Untuk long, take profit harus di atas entry."] };
        }
        tp = i.tpPrice;
    } else {
        tpDist = slDist * i.rr;
        tp = i.entry * (1 - s * tpDist);
    }

    // Liquidation: maintenance margin of the tier this size falls into (OKX tiers), else the fallback rate.
    const tier = i.tiers && i.tiers.length ? tierFor(notional, i.tiers) : null;
    const mmr = tier ? tier.mmr : i.mmr;
    const liqDist = 1 / i.leverage - mmr;
    const liq = i.entry * (1 + s * liqDist);

    const margin = notional / i.leverage;
    const feeSl = notional * (fe + fs);
    const feeTp = notional * (fe + ft);
    const loss = notional * slDist + feeSl;
    const gain = notional * tpDist - feeTp;

    const problems: string[] = [];
    const slBeforeLiq = s === 1 ? sl < liq : sl > liq;
    const minMultiple = liqDist > 0 ? risk / liqDist : Infinity;
    if (!slBeforeLiq) {
        problems.push(i.slMode === "budget"
            ? `Stop loss lewat harga likuidasi. Naikin ukuran posisi minimal ${Math.ceil(minMultiple * 100) / 100}× modal.`
            : "Stop loss lewat harga likuidasi. Dekatkan SL ke entry atau naikin leverage.");
    }
    if (tier && Number.isFinite(tier.maxLever) && i.leverage > tier.maxLever) {
        problems.push(`Leverage melebihi batas OKX untuk ukuran ini (maks ${tier.maxLever}×).`);
    }
    if (margin > i.equity) problems.push("Margin lebih besar dari modal. Kecilin ukuran posisi atau jauhkan SL.");
    if (!(tp > 0)) problems.push("Take profit jadi di bawah 0. Kecilin target R:R.");
    if (gain <= 0) problems.push("Fee lebih besar dari untung di take profit. Naikin target atau kecilin fee (pakai limit).");

    return {
        ok: true,
        result: {
            budget,
            notional,
            margin,
            sl,
            tp,
            slDist,
            tpDist,
            rr: tpDist / slDist,
            feeSl,
            feeTp,
            mmr,
            maxLever: tier && Number.isFinite(tier.maxLever) ? tier.maxLever : null,
            loss,
            gain,
            sizeCoin: notional / i.entry,
            liq,
            minMultiple,
            problems,
        },
    };
}

/** "65000", "65000.5" or "65000,5" -> number; "" -> NaN. Comma is a decimal mark, as in the OKX order form. */
export function parseInput(v: string): number {
    const t = v.trim().replace(/\s/g, "");
    if (t === "") return NaN;
    const n = Number(t.replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
}

/** Price as a plain string for the OKX order form, with precision that fits its magnitude. */
export function priceString(n: number): string {
    const a = Math.abs(n);
    const digits = a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 4 : 6;
    return String(Number(n.toFixed(digits)));
}
