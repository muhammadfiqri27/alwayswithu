import React, { useEffect, useState } from 'react';

const COINS_CONFIG: Record<string, { bg: string; draw: (s: number) => React.ReactNode }> = {
    BTC: { bg: '#F7931A', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><text textAnchor="middle" dominantBaseline="central" fontSize="17" fontWeight="700" fill="#fff" fontFamily="Arial">₿</text></g> },
    ETH: { bg: '#627EEA', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><polygon points="0,-11 6.5,0 0,4 -6.5,0" fill="rgba(255,255,255,0.9)" /><polygon points="0,4 6.5,0 0,14" fill="rgba(255,255,255,0.55)" /><polygon points="0,4 -6.5,0 0,14" fill="rgba(255,255,255,0.75)" /></g> },
    SOL: { bg: '#9945FF', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><rect x="-9" y="-9" width="18" height="3" rx="1.5" fill="rgba(255,255,255,0.95)" /><rect x="-9" y="-2" width="18" height="3" rx="1.5" fill="rgba(255,255,255,0.7)" /><rect x="-9" y="5" width="18" height="3" rx="1.5" fill="rgba(255,255,255,0.95)" /></g> },
    XRP: { bg: '#00AAE4', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><text textAnchor="middle" dominantBaseline="central" fontSize="15" fontWeight="700" fill="#fff" fontFamily="Arial">✕</text></g> },
    DOGE: { bg: '#C2A633', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><text textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="700" fill="#fff" fontFamily="Arial">Ð</text></g> },
    AVAX: { bg: '#E84142', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><polygon points="0,-11 11,9 -11,9" fill="none" stroke="#fff" strokeWidth="2.5" /></g> },
    LINK: { bg: '#2A5ADA', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><polygon points="0,-12 10,-6 10,6 0,12 -10,6 -10,-6" fill="none" stroke="#fff" strokeWidth="2" /><text textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="700" fill="#fff" fontFamily="Arial">L</text></g> },
    BNB: { bg: '#F3BA2F', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><text textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="700" fill="#fff" fontFamily="Arial">BNB</text></g> },
    OP: { bg: '#FF0420', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><circle cx="0" cy="0" r="8" fill="none" stroke="#fff" strokeWidth="2" /><text textAnchor="middle" dominantBaseline="central" fontSize="7" fontWeight="700" fill="#fff" fontFamily="Arial">OP</text></g> },
    ADA: { bg: '#0033AD', draw: (s) => <g transform={`translate(${s / 2},${s / 2}) scale(${s / 36})`}><text textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="700" fill="#fff" fontFamily="Arial">₳</text></g> },
};

// Sumber logo statis buat coin yang gak ada di COINS_CONFIG, dicoba
// berurutan (CDN publik gratis, gak butuh API key). Cakupannya kebanyakan
// coin besar/menengah — token baru/meme (MOODENG, dsb) biasanya belum
// ke-listing di sini.
const ICON_SOURCES = (symbolLower: string) => [
    `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${symbolLower}.png`,
    `https://assets.coincap.io/assets/icons/${symbolLower}@2x.png`,
    `https://cryptoicons.org/api/color/${symbolLower}/128`,
];

// Cache in-memory (per sesi tab) hasil pencarian CoinGecko, biar simbol yang
// sama gak nge-query API berkali-kali tiap komponen re-render / tiap row.
const coinGeckoCache = new Map<string, string | null>();

/**
 * Lapisan terakhir sebelum avatar lokal: CoinGecko punya database jauh lebih
 * luas daripada CDN icon statis manapun (termasuk token meme/baru kayak
 * MOODENG, HYPE, dst yang belum tentu ada di cryptocurrency-icons/coincap).
 * Endpoint /search publik ini gratis & gak butuh API key, tapi rate-limited
 * (~10-30 req/menit) — makanya di-cache per simbol biar gak boros call.
 *
 * PENTING: cuma pakai hasil pencarian kalau ada match simbol PERSIS. Query
 * pendek/ambigu (contoh: ticker "H") bisa nyangkut ke hasil fuzzy-search
 * CoinGecko yang gak nyambung sama sekali (mis. malah balikin logo Ethereum)
 * — nampilin logo coin yang SALAH lebih berbahaya di dashboard trading
 * daripada sekadar gak ada logo, jadi kalau gak ada exact match, function ini
 * sengaja return null (jatuh ke avatar inisial lokal) daripada nebak.
 */
async function resolveViaCoinGecko(symbolLower: string): Promise<string | null> {
    if (coinGeckoCache.has(symbolLower)) return coinGeckoCache.get(symbolLower)!;
    try {
        const res = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(symbolLower)}`);
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = await res.json();
        const coins: Array<{ symbol?: string; large?: string; thumb?: string }> = data?.coins || [];
        const match = coins.find((c) => c.symbol?.toLowerCase() === symbolLower);
        const url = match?.large || match?.thumb || null;
        coinGeckoCache.set(symbolLower, url);
        return url;
    } catch {
        coinGeckoCache.set(symbolLower, null);
        return null;
    }
}

// Warna deterministik (berdasar hash simbol) buat avatar fallback lokal,
// biar tiap coin selalu dapat warna yang sama tiap kali dirender.
const AVATAR_PALETTE = [
    '#F7931A', '#627EEA', '#9945FF', '#00AAE4', '#E84142', '#2A5ADA',
    '#F3BA2F', '#FF0420', '#0033AD', '#16C784', '#8247E5', '#EA3943',
];

function hashColor(symbol: string) {
    let hash = 0;
    for (let i = 0; i < symbol.length; i++) {
        hash = symbol.charCodeAt(i) + ((hash << 5) - hash);
    }
    return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

interface CoinIconProps {
    coinKey: string;
    size: number;
}

function LocalAvatar({ symbol, size }: { symbol: string; size: number }) {
    const initials = symbol.slice(0, 2);
    return (
        <div
            style={{
                width: size, height: size, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: hashColor(symbol),
            }}
        >
            <span style={{ color: '#fff', fontSize: size * 0.36, fontWeight: 700, fontFamily: 'Arial, sans-serif' }}>
                {initials}
            </span>
        </div>
    );
}

function CoinIcon({ coinKey, size }: CoinIconProps) {
    const symbol = coinKey.split("-")[0].toUpperCase();
    const symbolLower = symbol.toLowerCase();
    const sources = ICON_SOURCES(symbolLower);
    // attempt: index ke daftar sumber statis. Begitu melewati semua sumber
    // statis, kita coba CoinGecko sebelum jatuh ke avatar lokal.
    const [attempt, setAttempt] = useState(0);
    const [geckoUrl, setGeckoUrl] = useState<string | null | undefined>(undefined);
    const [geckoFailed, setGeckoFailed] = useState(false);

    const exhaustedStatic = attempt >= sources.length;

    useEffect(() => {
        if (!exhaustedStatic || COINS_CONFIG[symbol]) return;
        let cancelled = false;
        resolveViaCoinGecko(symbolLower).then((url) => {
            if (!cancelled) setGeckoUrl(url);
        });
        return () => {
            cancelled = true;
        };
    }, [exhaustedStatic, symbol, symbolLower]);

    if (COINS_CONFIG[symbol]) {
        return (
            <div style={{ width: size, height: size, borderRadius: '50%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: COINS_CONFIG[symbol].bg }}>
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                    {COINS_CONFIG[symbol].draw(size)}
                </svg>
            </div>
        );
    }

    if (!exhaustedStatic) {
        return (
            <img
                key={`static-${attempt}`}
                src={sources[attempt]}
                alt={symbol}
                width={size}
                height={size}
                style={{ borderRadius: "50%", display: "block", objectFit: "cover", background: hashColor(symbol) }}
                onError={() => setAttempt((a) => a + 1)}
            />
        );
    }

    // Sumber statis abis. Kalau CoinGecko ketemu & belum gagal load, pakai itu.
    if (geckoUrl && !geckoFailed) {
        return (
            <img
                key="gecko"
                src={geckoUrl}
                alt={symbol}
                width={size}
                height={size}
                style={{ borderRadius: "50%", display: "block", objectFit: "cover", background: hashColor(symbol) }}
                onError={() => setGeckoFailed(true)}
            />
        );
    }

    // Masih nunggu hasil CoinGecko (belum null/string) — tampilkan avatar
    // lokal sementara biar gak ada slot kosong, nanti otomatis kesubstitusi
    // begitu geckoUrl resolve jadi string.
    return <LocalAvatar symbol={symbol} size={size} />;
}

export default function renderCoinSvg(coinKey: string, size = 36) {
    return <CoinIcon coinKey={coinKey} size={size} />;
}
