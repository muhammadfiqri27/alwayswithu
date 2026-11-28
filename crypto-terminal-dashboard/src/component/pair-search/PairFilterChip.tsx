import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../store";
import { clearPairFilter } from "../../store/slices/PairFilterSlice";
import "../../style/PairFilter.scss";

/** Shows the active navbar pair filter inside a widget header; click to clear it. */
export default function PairFilterChip() {
    const pair = useSelector((s: RootState) => s.pairFilter.pair);
    const dispatch = useDispatch<AppDispatch>();
    if (!pair) return null;
    return (
        <button type="button" className="pair-filter-chip" onClick={() => dispatch(clearPairFilter())}
                aria-label={`Hapus filter pair ${pair}`} title="Hapus filter pair">
            {pair}<span aria-hidden="true">×</span>
        </button>
    );
}
