import { Provider } from 'react-redux';
import { store } from '../src/store';
import { ThemeProvider } from './hooks/useTheme';
import { useHashRoute } from './hooks/useHashRoute';
import MyPortfolio from './component/my-portfolio/MyPortfolio';
import JournalPage from './component/journal/JournalPage';
import TradePage from './component/trade-page/TradePage';
import AuthGate from './component/auth/AuthGate';
import { useSelector } from 'react-redux';
import type { RootState } from './store';

function Routes() {
    const route = useHashRoute();
    // Keyed by wallet: switching sub-account remounts the page, which restarts
    // its data fetches and re-subscribes the realtime stream to that wallet.
    const walletIndex = useSelector((s: RootState) => s.wallet.selectedIndex);
    if (route === 'journal') return <JournalPage key={walletIndex} />;
    if (route === 'trade') return <TradePage key={walletIndex} />;
    return <MyPortfolio key={walletIndex} />;
}

function App() {
    return (
        <ThemeProvider>
            <AuthGate>
                <Provider store={store}>
                    <Routes />
                </Provider>
            </AuthGate>
        </ThemeProvider>
    );
}

export default App;
