import '../../style/FundingRate.scss'
import { getExchangeStyle } from '../../utils/exchangeStyles';

interface FundingRateProps {
    exchangeName: string;
}

// NOTE: "132b" below is placeholder content, not live data — this component
// isn't wired to a real funding-rate feed yet (see Dashboard.tsx, currently
// unmounted).
function FundingRate({ exchangeName }: FundingRateProps) {

    const style = getExchangeStyle(exchangeName);

    return (
        <div className="fr-container">
            <div className="pair">BTC-USDT</div>
            <div className="funding-rate">132b</div>
            <div className="exchange" style={{ color: style.color, backgroundColor: style.bg, borderColor: style.border }}>{exchangeName}</div>

        </div>
    )
}

export default FundingRate;