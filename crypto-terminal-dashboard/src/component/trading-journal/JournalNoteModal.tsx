import { useEffect, useRef, useState } from "react";
import { deleteNote, saveNote, useJournal } from "../../journal/journalStore";
import type { ClosedTrade } from "../../utils/closedTrades";

interface Props {
    trade: ClosedTrade;
    onClose: () => void;
}

function num(v: string): number | undefined {
    const n = parseFloat(v.replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export default function JournalNoteModal({ trade, onClose }: Props) {
    const { notes, saving, saveError } = useJournal();
    const existing = notes[trade.key];

    const [sl, setSl] = useState(existing?.sl !== undefined ? String(existing.sl) : "");
    const [tp, setTp] = useState(existing?.tp !== undefined ? String(existing.tp) : "");
    // Auto-fill size dari margin × lev kalau belum ada catatan sebelumnya
    const autoSize = Math.round(trade.margin * trade.lev);
    const [size, setSize] = useState(
        existing?.size !== undefined ? String(existing.size) : String(autoSize)
    );
    const [text, setText] = useState(existing?.notes ?? "");

    const backdropRef = useRef<HTMLDivElement>(null);
    const firstRef = useRef<HTMLInputElement>(null);

    // Focus trap: focus first field on open
    useEffect(() => { firstRef.current?.focus(); }, []);

    // Close on Escape
    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [onClose]);

    const handleSave = async () => {
        await saveNote({
            id: trade.key,
            sl: num(sl),
            tp: num(tp),
            size: num(size),
            notes: text.trim(),
        });
        onClose();
    };

    const handleDelete = async () => {
        await deleteNote(trade.key);
        onClose();
    };

    const hasNote = !!existing;

    return (
        <div
            className="jnm-backdrop"
            ref={backdropRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Catatan jurnal — ${trade.coin}USDT ${trade.isLong ? "Long" : "Short"}`}
            onClick={(e) => { if (e.target === backdropRef.current) onClose(); }}
        >
            <div className="jnm-panel">
                <div className="jnm-header">
                    <div className="jnm-title">
                        <span className={`jnm-side ${trade.isLong ? "long" : "short"}`}>
                            {trade.isLong ? "Long" : "Short"}
                        </span>
                        <b>{trade.coin}USDT</b>
                        <span className="jnm-lev">{trade.lev}x</span>
                    </div>
                    <button type="button" className="jnm-close" onClick={onClose} aria-label="Tutup">✕</button>
                </div>

                <div className="jnm-body">
                    <div className="jnm-row3">
                        <label className="jnm-field">
                            <span>SL (harga)</span>
                            <input
                                ref={firstRef}
                                type="number"
                                min="0"
                                step="any"
                                placeholder="misal 60000"
                                value={sl}
                                onChange={(e) => setSl(e.target.value)}
                            />
                        </label>
                        <label className="jnm-field">
                            <span>TP (harga)</span>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder="misal 70000"
                                value={tp}
                                onChange={(e) => setTp(e.target.value)}
                            />
                        </label>
                        <label className="jnm-field">
                            <span>Size (USDT)</span>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder="misal 500"
                                value={size}
                                onChange={(e) => setSize(e.target.value)}
                            />
                        </label>
                    </div>

                    <label className="jnm-field jnm-notes-field">
                        <span>Catatan bebas</span>
                        <textarea
                            rows={4}
                            maxLength={2000}
                            placeholder="Alasan entry, kondisi pasar, pelajaran yang didapat…"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                        />
                        <span className="jnm-char">{text.length}/2000</span>
                    </label>

                    {saveError && (
                        <p className="jnm-error" role="alert">{saveError}</p>
                    )}
                </div>

                <div className="jnm-footer">
                    {hasNote && (
                        <button
                            type="button"
                            className="jnm-btn danger"
                            onClick={handleDelete}
                            disabled={saving}
                        >
                            Hapus catatan
                        </button>
                    )}
                    <button type="button" className="jnm-btn ghost" onClick={onClose} disabled={saving}>
                        Batal
                    </button>
                    <button type="button" className="jnm-btn primary" onClick={handleSave} disabled={saving}>
                        {saving ? "Menyimpan…" : "Simpan"}
                    </button>
                </div>
            </div>
        </div>
    );
}
