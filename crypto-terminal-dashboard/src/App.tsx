import { Provider, useSelector } from 'react-redux';
import { store, type RootState } from './store';
import { ThemeProvider } from './hooks/useTheme';
import { useHashRoute } from './hooks/useHashRoute';
import MyPortfolio from './component/my-portfolio/MyPortfolio';
import CalculatorPage from './component/calculator-page/CalculatorPage';
import AuthGate from './component/auth/AuthGate';
import CurrencyProvider from './currency/CurrencyProvider';
import ScreenerAlerts from './component/screener/ScreenerAlerts';

function Routes() {
    const route = useHashRoute();
    // Keyed by wallet: switching sub-account remounts the page, which restarts
    // its data fetches and re-subscribes the live updates to that wallet.
    const walletIndex = useSelector((s: RootState) => s.wallet.selectedIndex);
    if (route === 'calc') return <CalculatorPage key={walletIndex} />;
    return <MyPortfolio key={walletIndex} />;
}

function App() {
    return (
        <ThemeProvider>
            <AuthGate>
                <CurrencyProvider>
                    <Provider store={store}>
                        <Routes />
                        <ScreenerAlerts />
                    </Provider>
                </CurrencyProvider>
            </AuthGate>
        </ThemeProvider>
    );
}

export default App;
