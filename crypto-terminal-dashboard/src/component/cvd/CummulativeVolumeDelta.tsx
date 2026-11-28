import '../../style/CummulativeVolumeDelta.scss';
import { getExchangeStyle } from '../../utils/exchangeStyles';
import { useCryptoCVD } from "../../hooks/useCryptoCvd";

interface CummulativeVolumeDeltaProps {
    exchangeName: string;
}

function CummulativeVolumeDelta({ exchangeName }: CummulativeVolumeDeltaProps) {
    const { cvd, status } = useCryptoCVD(exchangeName);
    const style = getExchangeStyle(exchangeName);

    // Dynamic color: green when buy accumulation outweighs sell, red otherwise.
    const cvdColor = cvd > 0 ? "#059669" : cvd < 0 ? "#FF3366" : "#475569";
    const cvdContainerBorderColor = cvd > 0 ? "#0f0" : cvd < 0 ? "#FF3366" : "#475569";
  

    return (
        <div className="cvd-container" style={{ borderColor: cvdContainerBorderColor }}>
            <div className="pair">BTC-USDT</div>

            <div className="cvd" style={{ color: cvdColor }}>
                {status === "Connected"
                    ? `${cvd.toFixed(4)} BTC`
                    : "Connecting..."
                }
            </div>

            <div
                className="exchange"
                style={{
                    color: style.color,
                    backgroundColor: style.bg,
                    borderColor: style.border
                }}
            >
                {exchangeName}
            </div>
        </div>
    );
}

export default CummulativeVolumeDelta;