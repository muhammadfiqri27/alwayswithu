import '../../style/Navbar.scss'
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { type RootState } from '../../store';
import WalletSwitcher from "../wallet-switcher/WalletSwitcher";
import NotificationBell from "../notification-bell/NotificationBell";
import ThemeToggle from "../theme-toggle/ThemeToggle";
import { routeHref, useHashRoute } from "../../hooks/useHashRoute";
import { useAuth } from "../auth/authContext";
import PairSearch from "../pair-search/PairSearch";
import BtcPriceChip from "../price-chip/BtcPriceChip";

function Navbar() {

    const { portfolio } = useSelector((state: RootState) => state.ws);
    const equity = parseFloat(portfolio?.combinedEquityUsd ?? portfolio?.totalEq ?? "");
    const navBalance = Number.isFinite(equity)
        ? `$${equity.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : "—";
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
                    <a href={routeHref("trade")} role="tab" aria-selected={route === "trade"}
                       className={`nav-tab ${route === "trade" ? "active" : ""}`}>Trade</a>
                    <a href={routeHref("journal")} role="tab" aria-selected={route === "journal"}
                       className={`nav-tab ${route === "journal" ? "active" : ""}`}>Journal</a>
                </div>
                <PairSearch />

                <div className="header-center" style={{ display: "flex", alignItems: "center", gap: "12px", marginLeft: "16px" }}>
                    <BtcPriceChip />

                    <WalletSwitcher />
                </div>

                {/* Equity of the wallet selected in the switcher (Trading + Funding, from /topic/w{n}/portfolio). */}
                <div className="nav-bal" title="Total equity wallet aktif (Trading + Funding)">
                    <span className="label">BALANCE</span>
                    <span className="val">{navBalance}</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginLeft: "auto" }}>
                    <div className="conn-dot" title="Connected"></div>
                    <span className="utc-clock" id="utc-clock">UTC {wibTime}</span>
                </div>

                <div className="nav-icons">
                    <ThemeToggle />
                    <NotificationBell />
                    <div className="nav-icon" title="Settings">
                        {/* Inline SVG — see NotificationBell for why this project doesn't
                            use an icon-font class here (nothing was ever wired to render it). */}
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                             strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="3" />
                            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                        </svg>
                    </div>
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
