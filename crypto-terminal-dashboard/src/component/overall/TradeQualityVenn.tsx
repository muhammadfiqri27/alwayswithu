import type { OverallVenn } from "../../services/journalTypes";
import { fmtPct } from "../journal/journalFormat";

/**
 * Three-set Venn of closed trades: Profit × Pakai SL × Ada setup.
 * Region counts come from the backend already exclusive (each trade sits in
 * exactly one region), so this only places numbers. Colors are reinforced by
 * the set labels, never color alone.
 */
function TradeQualityVenn({ venn }: { venn: OverallVenn }) {
    const label = `Diagram Venn ${venn.total} trade: ${venn.all} trade profit, pakai stop loss, dan punya setup sekaligus. `
        + `Profit ${venn.win}, pakai SL ${venn.withStopLoss}, ada setup ${venn.withSetup}, di luar semua ${venn.none}.`;
    return (
        <div className="ov-venn">
            <svg viewBox="0 0 360 252" role="img" aria-label={label}>
                <circle className="ov-venn-w" cx="140" cy="100" r="84" />
                <circle className="ov-venn-s" cx="220" cy="100" r="84" />
                <circle className="ov-venn-p" cx="180" cy="168" r="84" />

                <text className="ov-venn-n" x="92" y="78">{venn.onlyWin}</text>
                <text className="ov-venn-n" x="268" y="78">{venn.onlyStopLoss}</text>
                <text className="ov-venn-n" x="180" y="228">{venn.onlySetup}</text>
                <text className="ov-venn-n" x="180" y="64">{venn.winAndStopLoss}</text>
                <text className="ov-venn-n" x="126" y="162">{venn.winAndSetup}</text>
                <text className="ov-venn-n" x="234" y="162">{venn.stopLossAndSetup}</text>
                <circle className="ov-venn-core" cx="180" cy="124" r="18" />
                <text className="ov-venn-n core" x="180" y="130">{venn.all}</text>

                <text className="ov-venn-l w" x="40" y="16" textAnchor="start">PROFIT {venn.win}</text>
                <text className="ov-venn-l s" x="320" y="16" textAnchor="end">PAKAI SL {venn.withStopLoss}</text>
                <text className="ov-venn-l p" x="352" y="246" textAnchor="end">ADA SETUP {venn.withSetup}</text>
            </svg>
            <div className="ov-venn-notes">
                <div><b className="ov-purple">{venn.all}</b> trade ideal: profit + pakai SL + ada setup</div>
                <div>
                    Win rate pakai SL + setup{" "}
                    <b className="pos">{venn.winRateWithStopLossAndSetup === null ? "—" : fmtPct(venn.winRateWithStopLossAndSetup)}</b>
                    {" "}({venn.stopLossAndSetupTrades} trade) · tanpa SL{" "}
                    <b className="neg">{venn.winRateWithoutStopLoss === null ? "—" : fmtPct(venn.winRateWithoutStopLoss)}</b>
                    {" "}({venn.noStopLossTrades} trade)
                </div>
                <div className="ov-muted">{venn.none} trade di luar semua lingkaran (loss/BE, tanpa SL, tanpa setup)</div>
            </div>
        </div>
    );
}

export default TradeQualityVenn;
