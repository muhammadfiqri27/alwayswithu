import { useEffect, useState } from "react";
import type { JournalTrade, OkxPositionCandidate } from "../../services/journalTypes";
import { JournalApiError } from "../../services/journalApi";
import OkxPositionList from "./OkxPositionList";
import { fmtDateTime, fmtNum, fmtPrice, fmtUsd, pnlClass } from "./journalFormat";

interface Props {
    trade: JournalTrade;
    onConfirm: (c: OkxPositionCandidate) => Promise<void>;
    onClose: () => void;
}

/**
 * "Tautkan ke OKX": pick the OKX position a hand-written trade belongs to.
 * Numbers are replaced with OKX's; setup, notes, tags, rating and SL/TP stay.
 */
function LinkOkxDialog({ trade, onConfirm, onClose }: Props) {
    const [picked, setPicked] = useState<OkxPositionCandidate | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const confirm = async () => {
        if (!picked) return;
        setSaving(true);
        setError(null);
        try {
            await onConfirm(picked);
        } catch (err) {
            setError(err instanceof JournalApiError ? err.message : "Gagal menautkan trade.");
            setSaving(false);
        }
    };

    const rows: { label: string; manual: string; okx: string }[] = picked ? [
        { label: "Pair / side", manual: `${trade.symbol} ${trade.side}`, okx: `${picked.symbol} ${picked.side}` },
        { label: "Entry → Exit", manual: `${fmtPrice(trade.entryPrice)} → ${fmtPrice(trade.exitPrice)}`, okx: `${fmtPrice(picked.entryPrice)} → ${fmtPrice(picked.exitPrice)}` },
        { label: "Size", manual: fmtNum(trade.size, 6), okx: fmtNum(picked.size, 6) },
        { label: "Fee", manual: fmtUsd(trade.fees), okx: fmtUsd(picked.fees) },
        { label: "Net PnL", manual: fmtUsd(trade.realizedPnl, { sign: true }), okx: fmtUsd(picked.realizedPnl, { sign: true }) },
        { label: "Waktu entry", manual: fmtDateTime(trade.openedAt), okx: fmtDateTime(picked.openedAt) },
    ] : [];
    const sideMismatch = picked && (picked.side !== trade.side);

    return (
        <div className="jf-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div className="jf-modal okx-link-modal" role="dialog" aria-labelledby="okx-link-title">
                <header className="jf-header">
                    <h2 id="okx-link-title">Tautkan ke OKX</h2>
                    <button type="button" className="j-icon-btn" onClick={onClose} aria-label="Tutup">✕</button>
                </header>

                <div className="okx-link-body">
                    <div className="okx-link-ref">
                        <span className="j-muted">Trade manual</span>
                        <b>{trade.symbol}</b>
                        <span className={`j-side ${trade.side.toLowerCase()}`}>{trade.side === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>
                        <span>{fmtPrice(trade.entryPrice)} → {fmtPrice(trade.exitPrice)}</span>
                        <span>{fmtNum(trade.size, 6)}</span>
                        <span className="j-muted">{fmtDateTime(trade.openedAt)}</span>
                        <span className={pnlClass(trade.realizedPnl)}>{fmtUsd(trade.realizedPnl, { sign: true })}</span>
                    </div>
                    <p className="okx-link-help">
                        Pilih posisi OKX yang sama dengan trade ini. Yang paling mirip ada di atas (tanda <b>Cocok</b>).
                    </p>

                    <OkxPositionList mode="link" reference={trade} selectedId={picked?.externalId ?? null}
                                     onSelect={(c) => { setPicked(c); setError(null); }} />

                    {picked && (
                        <div className="okx-link-confirm">
                            <table className="okx-compare">
                                <thead>
                                    <tr><th /><th>Sekarang (manual)</th><th>Setelah ditautkan (OKX)</th></tr>
                                </thead>
                                <tbody>
                                    {rows.map((r) => (
                                        <tr key={r.label} className={r.manual !== r.okx ? "changed" : ""}>
                                            <th scope="row">{r.label}</th><td>{r.manual}</td><td>{r.okx}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <p className="okx-link-note">
                                Angka trade diganti dengan data OKX. Setup, catatan, tag, rating, emosi dan SL/TP tetap.
                            </p>
                            {picked.inJournal && (
                                <p className="okx-link-warn">
                                    Posisi ini <b>sudah ada di journal</b> (hasil Import OKX). Catatan &amp; review dari trade manual
                                    akan digabung ke baris itu, lalu trade manual ini dihapus supaya tidak dobel.
                                </p>
                            )}
                            {sideMismatch && (
                                <p className="okx-link-warn">Side berbeda ({trade.side} vs {picked.side}). Pastikan ini posisi yang benar.</p>
                            )}
                        </div>
                    )}
                </div>

                <footer className="jf-footer">
                    {error && <span className="jf-submit-error" role="alert">{error}</span>}
                    <button type="button" className="j-btn ghost" onClick={onClose}>Batal</button>
                    <button type="button" className="j-btn primary" disabled={!picked || saving} onClick={confirm}>
                        {saving ? "Menautkan…" : picked?.inJournal ? "Gabungkan" : "Tautkan"}
                    </button>
                </footer>
            </div>
        </div>
    );
}

export default LinkOkxDialog;
