// NOTE: not currently mounted anywhere — App.tsx renders <MyPortfolio /> only.
// Kept as an earlier standalone prototype screen (single-exchange price/CVD/
// funding-rate cards) predating the multi-wallet dashboard. Safe to delete if
// no longer needed, or re-wire behind a route if it should come back.
import PriceCard from '../component/price-card/PriceCard'
import CummulativeVolumeDelta from '../component/cvd/CummulativeVolumeDelta'
import FundingRate from '../component/funding-rate/FundingRate'
import '../style/Dashboard.scss'
import { useCryptoWebSocket } from "../hooks/useCryptoWebSocket"



function CryptoCard({ name, pair }: { name: string; pair: string }) {
   
    const { price, status } = useCryptoWebSocket(name);

    return <PriceCard exchangeName={name} price={price} status={status} pair={pair }></PriceCard>
}

function Dashboard() {

   
    const myExchanges = [
        { name: "binance", pair: "BTCUSDT PERP" },
        { name: "okx", pair: "BTCUSDT PERP" },
        { name: "bybit", pair: "BTCUSDT PERP" },
        { name: "pyth", pair: "BTCUSDT SPOT"}
    ];
    const exchange = ["binance", "bybit", "okx"]

    return (


        <div className="container">
   
            <p className="dashboard-title">Crypto Terminal Dashboard</p>

            <div className="container-2">
                 <div className="card">
                    <p className="card-title">REAL-TIME PRICE</p>
                    {myExchanges.map((item, index) => (
                        <CryptoCard key={index} name={item.name} pair={item.pair}></CryptoCard>
                    ))}
                </div>



                <div className="card-2">
                    <div className="card-cvd">
                        <p className="card-cvd-title">CUMMULATIVE VOLUME DELTA (CVD)</p>
                        {exchange.map((name) => (<CummulativeVolumeDelta exchangeName={name}></CummulativeVolumeDelta>
                        ))}
                    </div>

                    <div className="card-fr">
                        <p className="fr-title">FUNDING RATE</p>
                        {exchange.map((name) => (<FundingRate exchangeName={name}></FundingRate>
                        ))}
                    </div>
                </div>


          </div>
        </div>
    );
}

export default Dashboard
