import { useCallback, useEffect, useMemo, useState } from "react";
import { useDispatch } from "react-redux";
import type { AppDispatch } from "../../store";
import Navbar from "../navbar/NavBar";
import TradePanel, { type OrderFormState, type OrderPrefill } from "../trade-panel/TradePanel";
import PositionCalculator from "../position-calculator/PositionCalculator";
import OpenPosition from "../open-position/OpenPosition";
import ActiveOrders from "../active-orders/ActiveOrders";
import AccountRiskSummary from "../account-risk/AccountRiskSummary";
import ChecklistPanel from "./ChecklistPanel";
import PlanChart from "./PlanChart";
import { checklistBlocker, itemStates } from "./checklistState";
import { startOKXPrivateStream, stopOKXPrivateStream } from "../../services/OkxWsServices";
import { cancelOrder, fetchActiveOrders, fetchActivePosition } from "../../store/slices/WebSocketSlice";
import { tradingApi } from "../../services/tradingApi";
import { journalApi } from "../../services/journalApi";
import type {
    ChecklistEvaluation,
    ChecklistItem,
    ChecklistItemInput,
    ChecklistSubmission,
    OrderPlan,
} from "../../services/tradingTypes";
import type { Order } from "../../utils/okxMappers";
import "../../style/MyPortfolio.scss";
import "../../style/TradePage.scss";

/** Live preview runs this long after the last keystroke. */
const PREVIEW_DEBOUNCE_MS = 600;
/** Placeholder id for live previews (nothing is ever placed with it). */
const PREVIEW_ID = "livepreview0";

/**
 * Trade tab (#/trade): pre-trade checklist, plan chart and the order ticket in
 * one place. The order button stays locked until the checklist is complete;
 * the server checks the same rules again on preview and on place.
 */
function TradePage() {
    const dispatch = useDispatch<AppDispatch>();

    // Same bootstrap as the Terminal: orders/positions + private stream.
    useEffect(() => {
        dispatch(fetchActiveOrders());
        dispatch(fetchActivePosition());
        startOKXPrivateStream(dispatch);
        return () => stopOKXPrivateStream();
    }, [dispatch]);

    const handleCancel = async (order: Order) => {
        await dispatch(cancelOrder({ ordId: String(order.id), instId: order.instId })).unwrap();
        void dispatch(fetchActiveOrders());
    };

    // ---- checklist rules + trading status ----------------------------------
    const [items, setItems] = useState<ChecklistItem[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [required, setRequired] = useState(true);
    const [setupOptions, setSetupOptions] = useState<string[]>([]);

    useEffect(() => {
        let alive = true;
        tradingApi.checklist()
            .then((list) => alive && setItems(list))
            .catch((e: unknown) => alive && setLoadError(e instanceof Error ? `Checklist gagal dimuat: ${e.message}` : "Checklist gagal dimuat"));
        tradingApi.status()
            .then((s) => alive && setRequired(s.requireChecklist !== false))
            .catch(() => { /* TradePanel shows status errors */ });
        journalApi.getMeta()
            .then((m) => alive && setSetupOptions(m.setups))
            .catch(() => { /* suggestions only */ });
        return () => {
            alive = false;
        };
    }, []);

    const [checked, setChecked] = useState<Set<number>>(() => new Set());
    const [entryReason, setEntryReason] = useState("");
    const [setup, setSetup] = useState("");

    const toggle = (id: number) =>
        setChecked((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    const reset = useCallback(() => {
        setChecked(new Set());
        setEntryReason("");
        setSetup("");
    }, []);

    const saveItems = async (rows: ChecklistItemInput[]) => {
        const saved = await tradingApi.saveChecklist(rows);
        setItems(saved);
        // Ticks of deleted items must not linger.
        const ids = new Set(saved.map((i) => i.id));
        setChecked((prev) => new Set([...prev].filter((id) => ids.has(id))));
    };

    // ---- order form -> live server check (auto rules) ----------------------
    const [form, setForm] = useState<OrderFormState | null>(null);
    const draftKey = form?.draft ? JSON.stringify(form.draft) : "";
    const [live, setLive] = useState<{ key: string; evaluation: ChecklistEvaluation | null; plan: OrderPlan | null; error: string | null }>(
        { key: "", evaluation: null, plan: null, error: null });

    useEffect(() => {
        if (!draftKey) return;
        let alive = true;
        const timer = setTimeout(() => {
            const draft = JSON.parse(draftKey) as NonNullable<OrderFormState["draft"]>;
            tradingApi.preview({ ...draft, clientOrderId: PREVIEW_ID, checklist: { entryReason: "", setup: null, checkedItemIds: [] } })
                .then((r) => alive && setLive({ key: draftKey, evaluation: r.checklist, plan: r.plan, error: null }))
                .catch((e: unknown) => alive && setLive({ key: draftKey, evaluation: null, plan: null, error: e instanceof Error ? e.message : "gagal" }));
        }, PREVIEW_DEBOUNCE_MS);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [draftKey]);

    const fresh = draftKey !== "" && live.key === draftKey;
    const liveCheck = {
        formComplete: draftKey !== "",
        previewing: draftKey !== "" && !fresh,
        evaluation: fresh ? live.evaluation : null,
        previewError: fresh ? live.error : null,
    };
    const states = itemStates(items ?? [], checked, liveCheck);
    const blocker = required ? checklistBlocker(items, states, entryReason) : null;

    const submission: ChecklistSubmission = useMemo(() => ({
        entryReason: entryReason.trim(),
        setup: setup.trim() || null,
        checkedItemIds: [...checked],
    }), [entryReason, setup, checked]);

    // Position calculator dialog -> order ticket.
    const [prefill, setPrefill] = useState<OrderPrefill | null>(null);
    const [calcOpen, setCalcOpen] = useState(false);
    const openCalc = useCallback(() => setCalcOpen(true), []);
    const closeCalc = useCallback(() => setCalcOpen(false), []);

    const plan = fresh ? live.plan : null;
    const instId = form?.instId ?? "BTC-USDT-SWAP";

    return (
        <>
            <Navbar />
            <div className="trade-page">
                <aside className="tr-col tr-left" aria-label="Checklist">
                    <ChecklistPanel
                        items={items}
                        loadError={loadError}
                        states={states}
                        onToggle={toggle}
                        entryReason={entryReason}
                        onReasonChange={setEntryReason}
                        setup={setup}
                        onSetupChange={setSetup}
                        setupOptions={setupOptions}
                        required={required}
                        onReset={reset}
                        onSave={saveItems}
                    />
                </aside>

                <main className="tr-col tr-center">
                    <PlanChart
                        instId={instId}
                        side={form?.side ?? "LONG"}
                        entry={form?.orderType === "LIMIT" ? form.price : plan?.entryPrice ?? null}
                        stopLoss={form?.stopLoss ?? null}
                        takeProfit={form?.takeProfit ?? null}
                    />
                    <div className="tr-grid">
                        <OpenPosition />
                        <ActiveOrders onCancel={handleCancel} />
                    </div>
                </main>

                <aside className="tr-col tr-right" aria-label="Order">
                    <TradePanel
                        checklist={submission}
                        checklistBlocker={blocker}
                        onFormChange={setForm}
                        onPlaced={reset}
                        prefill={prefill}
                        onOpenCalculator={openCalc}
                    />
                    <AccountRiskSummary />
                </aside>
            </div>
            {calcOpen && <PositionCalculator instId={instId} onClose={closeCalc} onFill={setPrefill} />}
        </>
    );
}

export default TradePage;
