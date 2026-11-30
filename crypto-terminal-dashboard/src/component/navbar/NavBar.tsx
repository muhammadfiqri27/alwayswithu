import '../../style/Navbar.scss'
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { type RootState } from '../../store';
import WalletSwitcher from "../wallet-switcher/WalletSwitcher";
import ThemeToggle from "../theme-toggle/ThemeToggle";
import { routeHref, useHashRoute } from "../../hooks/useHashRoute";
import { useAuth } from "../auth/authContext";
import PairSearch from "../pair-search/PairSearch";
import BtcPriceChip from "../price-chip/BtcPriceChip";
import CurrencyToggle from "../currency-toggle/CurrencyToggle";
import { useCurrency } from "../../currency/useCurrency";

function Navbar() {

    const { portfolio } = useSelector((state: RootState) => state.ws);
    const equity = parseFloat(portfolio?.combinedEquityUsd ?? portfolio?.totalEq ?? "");
    const { fmt } = useCurrency();
    const navBalance = Number.isFinite(equity) ? fmt(equity) : "—";
    const route = useHashRoute();
    const { username, logout } = useAuth();

    // Live clock — ticks every second. Time value is WIB (Asia/Jakarta,
    // UTC+7, no DST), but the label next to it intentionally reads "UTC"
    // (requested as-is — heads up that this is technically a mislabel).
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(id);
    }, []);
    const wibTime = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour12: false });

    return (
        <>
            <nav className="navbar">
                <div className="logo">Crypto<span> Terminal</span></div>

                <div className="nav-tabs" role="tablist" aria-label="Halaman">
                    <a href={routeHref("terminal")} role="tab" aria-selected={route === "terminal"}
                       className={`nav-tab ${route === "terminal" ? "active" : ""}`}>Terminal</a>
                    <a href={routeHref("calc")} role="tab" aria-selected={route === "calc"}
                       className={`nav-tab ${route === "calc" ? "active" : ""}`}>Kalkulator</a>
                </div>
                <PairSearch />

                <div className="header-center">
                    <BtcPriceChip />

                    <WalletSwitcher />
                </div>

                {/* Equity of the wallet selected in the switcher (Trading + Funding, from the Worker's /api/live). */}
                <div className="nav-bal" title="Total equity wallet aktif (Trading + Funding)">
                    <span className="label">BALANCE</span>
                    <span className="val">{navBalance}</span>
                </div>

                <div className="nav-clock">
                    <div className="conn-dot" title="Connected"></div>
                    <span className="utc-clock" id="utc-clock">UTC {wibTime}</span>
                </div>

                <div className="nav-icons">
                    <CurrencyToggle />
                    <ThemeToggle />
                    <div className="avatar" title={username ?? ""}>{(username ?? "?").slice(0, 2).toUpperCase()}</div>
                    <button type="button" className="nav-icon nav-logout" title="Logout" aria-label="Logout" onClick={() => { void logout(); }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                             strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                            <polyline points="16 17 21 12 16 7" />
                            <line x1="21" y1="12" x2="9" y2="12" />
                        </svg>
                    </button>
                </div>
            </nav>
    </>
    )
}

export default Navbar;
