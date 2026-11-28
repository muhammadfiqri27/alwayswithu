import { useState } from "react";
import { MIN_REASON, type ItemState } from "./checklistState";
import type {
    ChecklistItem,
    ChecklistItemInput,
    ChecklistRule,
} from "../../services/tradingTypes";

const MAX_REASON = 1000;
const MAX_ITEMS = 20;

const RULES: { value: ChecklistRule; label: string; unit?: string; min?: number; max?: number; step?: number }[] = [
    { value: "MANUAL", label: "Manual — centang sendiri" },
    { value: "STOP_LOSS", label: "Otomatis — ada stop loss" },
    { value: "MAX_RISK_PCT", label: "Otomatis — risk maks % equity", unit: "%", min: 0.01, max: 100, step: 0.1 },
    { value: "MIN_RR", label: "Otomatis — R:R minimal", unit: "R", min: 0.1, max: 20, step: 0.1 },
    { value: "MAX_LEVERAGE", label: "Otomatis — leverage maks", unit: "x", min: 1, max: 125, step: 1 },
];
const ruleInfo = (r: ChecklistRule) => RULES.find((x) => x.value === r) ?? RULES[0];

interface Props {
    items: ChecklistItem[] | null;
    loadError: string | null;
    states: Map<number, ItemState>;
    onToggle: (id: number) => void;
    entryReason: string;
    onReasonChange: (v: string) => void;
    setup: string;
    onSetupChange: (v: string) => void;
    setupOptions: string[];
    required: boolean;
    onReset: () => void;
    onSave: (items: ChecklistItemInput[]) => Promise<void>;
}

type Row = { key: string; id: number | null; label: string; rule: ChecklistRule; threshold: string };

let rowSeq = 0;
const toRow = (i: ChecklistItem): Row => ({
    key: `r${++rowSeq}`, id: i.id, label: i.label, rule: i.rule, threshold: i.threshold == null ? "" : String(i.threshold),
});

/**
 * Pre-trade checklist: manual items are ticked here, automatic ones are
 * decided by the server from the order form (live preview). The order button
 * stays locked until everything passes and an entry reason is written.
 */
export default function ChecklistPanel(p: Props) {
    const [editing, setEditing] = useState<Row[] | null>(null);
    const [saving, setSaving] = useState(false);
    const [editError, setEditError] = useState<string | null>(null);

    const items = p.items ?? [];
    const passed = items.filter((i) => {
        const s = p.states.get(i.id);
        return s?.kind === "pass" || (s?.kind === "manual" && s.checked);
    }).length;
    const reasonLen = p.entryReason.trim().length;
    const done = passed + (reasonLen >= MIN_REASON ? 1 : 0);
    const total = items.length + 1;

    const startEdit = () => {
        setEditError(null);
        setEditing(items.map(toRow));
    };

    const updateRow = (key: string, patch: Partial<Row>) =>
        setEditing((rows) => rows && rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

    const move = (idx: number, dir: -1 | 1) =>
        setEditing((rows) => {
            if (!rows) return rows;
            const j = idx + dir;
            if (j < 0 || j >= rows.length) return rows;
            const next = rows.slice();
            [next[idx], next[j]] = [next[j], next[idx]];
            return next;
        });

    const save = async () => {
        if (!editing) return;
        const out: ChecklistItemInput[] = [];
        for (const r of editing) {
            const label = r.label.trim();
            if (!label) return setEditError("Setiap item butuh label.");
            const info = ruleInfo(r.rule);
            let threshold: number | null = null;
            if (info.unit) {
                const n = Number(r.threshold.replace(",", "."));
                if (!Number.isFinite(n) || n < (info.min ?? 0) || n > (info.max ?? Infinity)) {
                    return setEditError(`"${label}": nilai harus antara ${info.min} dan ${info.max}.`);
                }
                threshold = n;
            }
            out.push({ id: r.id, label, rule: r.rule, threshold });
        }
        setSaving(true);
        setEditError(null);
        try {
            await p.onSave(out);
            setEditing(null);
        } catch (e) {
            setEditError(e instanceof Error ? e.message : "Gagal menyimpan checklist");
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="card ck" aria-labelledby="ck-title">
            <div className="card-header">
                <span className="card-title" id="ck-title">Checklist pra-trade</span>
                {!editing && p.items && (
                    <button type="button" className="ck-link" onClick={startEdit}>✎ Edit</button>
                )}
            </div>

            {p.loadError && <div className="ck-banner err" role="alert">{p.loadError}</div>}
            {!p.items && !p.loadError && <div className="ck-muted">Memuat checklist…</div>}

            {p.items && !editing && (
                <>
                    <div className="ck-progress" aria-label={`${done} dari ${total} terpenuhi`}>
                        <div className="ck-progress-bar"><span style={{ width: `${(done / total) * 100}%` }} /></div>
                        <span className={done === total ? "pos" : ""}>{done}/{total}</span>
                    </div>
                    <p className="ck-muted">
                        {p.required
                            ? "Order terkunci sampai semua terpenuhi. Item OTO dicek server dari form order."
                            : "Checklist opsional (APP_TRADING_REQUIRE_CHECKLIST=false), tapi tetap tersimpan ke Journal."}
                    </p>

                    <ul className="ck-list">
                        {items.map((item) => {
                            const s = p.states.get(item.id) ?? { kind: "manual", checked: false };
                            if (s.kind === "manual") {
                                return (
                                    <li key={item.id} className={`ck-item ${s.checked ? "ok" : ""}`}>
                                        <label>
                                            <input type="checkbox" checked={s.checked} onChange={() => p.onToggle(item.id)} />
                                            <span className="ck-label">{item.label}</span>
                                        </label>
                                    </li>
                                );
                            }
                            return (
                                <li key={item.id} className={`ck-item auto ${s.kind === "pass" ? "ok" : s.kind === "fail" ? "bad" : "wait"}`}>
                                    <span className="ck-mark" aria-hidden="true">{s.kind === "pass" ? "✓" : s.kind === "fail" ? "✗" : "…"}</span>
                                    <span className="ck-body">
                                        <span className="ck-label">{item.label} <em className="ck-auto">OTO</em></span>
                                        {s.detail && <small>{s.detail}</small>}
                                    </span>
                                    <span className="sr-only">{s.kind === "pass" ? "terpenuhi" : s.kind === "fail" ? "tidak terpenuhi" : "menunggu"}</span>
                                </li>
                            );
                        })}
                        {items.length === 0 && <li className="ck-muted">Belum ada item — klik Edit untuk menambah.</li>}
                    </ul>

                    <label className="ck-field">
                        <span>Alasan entry <b aria-hidden="true">*</b></span>
                        <textarea value={p.entryReason} maxLength={MAX_REASON} rows={3}
                                  onChange={(e) => p.onReasonChange(e.target.value)}
                                  placeholder="Kenapa entry di sini? Setup, konfirmasi, invalidasi…"
                                  aria-required="true" aria-invalid={reasonLen > 0 && reasonLen < MIN_REASON} />
                        <small className={reasonLen > 0 && reasonLen < MIN_REASON ? "neg" : ""}>
                            {reasonLen < MIN_REASON ? `min. ${MIN_REASON} karakter` : `${p.entryReason.length}/${MAX_REASON}`}
                        </small>
                    </label>

                    <label className="ck-field">
                        <span>Setup (opsional)</span>
                        <input value={p.setup} maxLength={64} list="ck-setups" onChange={(e) => p.onSetupChange(e.target.value)}
                               placeholder="mis. Breakout retest" />
                        <datalist id="ck-setups">
                            {p.setupOptions.map((s) => <option key={s} value={s} />)}
                        </datalist>
                    </label>

                    <div className="ck-actions">
                        <button type="button" className="ck-link" onClick={p.onReset}>Reset centang & alasan</button>
                    </div>
                </>
            )}

            {editing && (
                <div className="ck-editor">
                    <p className="ck-muted">Item OTO dicek server dari order (tidak bisa dicentang manual). Urutan di sini = urutan tampil.</p>
                    <ol className="ck-rows">
                        {editing.map((r, idx) => {
                            const info = ruleInfo(r.rule);
                            return (
                                <li key={r.key} className="ck-row">
                                    <input className="ck-row-label" value={r.label} maxLength={120} aria-label={`Label item ${idx + 1}`}
                                           onChange={(e) => updateRow(r.key, { label: e.target.value })} placeholder="Label item" />
                                    <div className="ck-row-line">
                                        <select value={r.rule} aria-label={`Jenis aturan item ${idx + 1}`}
                                                onChange={(e) => {
                                                    const rule = e.target.value as ChecklistRule;
                                                    const ni = ruleInfo(rule);
                                                    updateRow(r.key, { rule, threshold: ni.unit ? (r.threshold || String(rule === "MAX_LEVERAGE" ? 10 : rule === "MIN_RR" ? 2 : 1)) : "" });
                                                }}>
                                            {RULES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                                        </select>
                                        {info.unit && (
                                            <span className="ck-th">
                                                <input inputMode="decimal" value={r.threshold} aria-label={`Batas item ${idx + 1}`}
                                                       onChange={(e) => updateRow(r.key, { threshold: e.target.value })} />
                                                <span>{info.unit}</span>
                                            </span>
                                        )}
                                        <span className="ck-row-btns">
                                            <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} aria-label={`Naikkan item ${idx + 1}`}>↑</button>
                                            <button type="button" onClick={() => move(idx, 1)} disabled={idx === editing.length - 1} aria-label={`Turunkan item ${idx + 1}`}>↓</button>
                                            <button type="button" className="del" aria-label={`Hapus item ${idx + 1}`}
                                                    onClick={() => setEditing(editing.filter((x) => x.key !== r.key))}>✕</button>
                                        </span>
                                    </div>
                                </li>
                            );
                        })}
                    </ol>
                    <button type="button" className="ck-add" disabled={editing.length >= MAX_ITEMS}
                            onClick={() => setEditing([...editing, { key: `r${++rowSeq}`, id: null, label: "", rule: "MANUAL", threshold: "" }])}>
                        + Tambah item {editing.length >= MAX_ITEMS ? `(maks ${MAX_ITEMS})` : ""}
                    </button>
                    {editError && <div className="ck-banner err" role="alert">{editError}</div>}
                    <div className="ck-actions">
                        <button type="button" className="ck-btn ghost" onClick={() => setEditing(null)} disabled={saving}>Batal</button>
                        <button type="button" className="ck-btn" onClick={save} disabled={saving}>{saving ? "Menyimpan…" : "Simpan checklist"}</button>
                    </div>
                </div>
            )}
        </section>
    );
}
