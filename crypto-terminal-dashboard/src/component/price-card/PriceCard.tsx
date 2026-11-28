import type { CSSProperties } from "react";
import "../../style/PriceCard.scss";
import { getExchangeStyle } from "../../utils/exchangeStyles";

interface PriceCardProps {
    exchangeName: string;
    pair: string;
    price: string;
    status: string;
}

function PriceCard({ exchangeName, pair, price, status }: PriceCardProps) {
    const style = getExchangeStyle(exchangeName);

    // Modern palette: soft emerald & rose pink
    const isNegative = price.includes("(-");
    const isNeutral = !price.includes("(");
    const themeColor = isNeutral ? "#475569" : isNegative ? "#FF3366" : "#059669";


    return (
        <div
            className="price-card-container"
            style={{ "--theme-color": themeColor } as CSSProperties}
        >
          
           
            <div className="style-exchange" style={{
                backgroundColor: style.bg,
                borderColor: style.border,} }>
                <img src={`public/assets/${exchangeName}.png`} alt={exchangeName} />
            <p
                className="exchange"
                style={{
                    color: style.color,
                }}
            >
                {exchangeName}
                </p>

                </div>

                <div className="status-indicator">
                    <span className="dot"></span>
                    {status}
                </div>
            
            <p className="pair">{pair}</p>
            <p className="price">{price}</p>
          
        </div>
    );
}

export default PriceCard;