import React, { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import renderCoinSvg from '../render-coin/RenderCoin';
import '../../style/ShareCard.scss';

// Persisted across sessions so the user's privacy choice ("sembunyikan
// margin & profit") sticks the next time they open a share card, instead of
// having to re-toggle it every single time.
const HIDE_AMOUNTS_KEY = 'fp_share_hide_amounts';

export interface ShareStat {
    label: string;
    value: string;
    /** Flag stats that reveal absolute money (margin, size, fee, etc.) so
     * they can be masked separately from non-sensitive stats like duration
     * or liquidation price. */
    sensitive?: boolean;
}

export interface ShareCardData {
    coin: string;
    pair: string;
    side: 'LONG' | 'SHORT';
    leverage: string;
    marginType?: string;
    status: 'OPEN' | 'CLOSED';
    pnlPct: number;
    pnlUsd?: string;
    entryPrice: string;
    exitLabel: string;
    exitPrice: string;
    stats?: ShareStat[];
    timestamp?: string;
}

interface ShareCardProps {
    data: ShareCardData;
    onClose: () => void;
}

// html2canvas can only rasterize an <img> bitmap when it's same-origin or the
// server that served it actually sent an Access-Control-Allow-Origin header
// — `useCORS: true` alone doesn't grant that, it just tells html2canvas to
// *attempt* a CORS-mode reload. Several of the coin-logo CDNs RenderCoin
// falls through to (CoinGecko's asset CDN in particular, which is where a
// newer/less common ticker like HYPE usually ends up resolving to) don't
// send that header, so the reload silently fails and html2canvas skips
// drawing the bitmap entirely — only the icon element's own fallback
// background-color paints through in the saved/copied PNG. This is why the
// logo shows fine live (a plain <img> doesn't need CORS just to display)
// but turns into a flat colored circle the moment it's exported.
//
// Fix: right before capture, re-fetch every external logo through a public
// CORS-safe image proxy and inline it as a data: URL. A data URL is always
// canvas-safe regardless of what the original CDN sends, so this works no
// matter which of the fallback sources RenderCoin ended up using.
const CORS_IMAGE_PROXY = (url: string) => `https://wsrv.nl/?url=${encodeURIComponent(url)}`;

async function toInlineDataUrl(src: string): Promise<string | null> {
    try {
        const res = await fetch(CORS_IMAGE_PROXY(src), { mode: 'cors' });
        if (!res.ok) throw new Error(`proxy status ${res.status}`);
        const blob = await res.blob();
        return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
}

// Brand mark for the shareable card — kept deliberately plain/minimal: a
// flat rounded square in the card's own background tone, a single accent
// color line-chart tick, no gradients, no extra flourishes.
export const FiqriLogo: React.FC<{ size?: number }> = ({ size = 28 }) => (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#141822" stroke="#242a38" strokeWidth="1" />
        <path
            d="M8 20.5 L13 15.5 L17 18.5 L24 10.5"
            stroke="#4a9eff"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
        />
        <circle cx="24" cy="10.5" r="1.7" fill="#4a9eff" />
    </svg>
);

// Big faint watermark of the traded coin sitting behind the card content —
// deliberately NOT a grayscale-filtered copy of the real (often colorful,
// sometimes externally-loaded) coin icon: html2canvas doesn't reliably apply
// CSS `filter` to captured elements, so a grayscale() on a live logo can come
// back full-color in the saved/copied image. Drawing our own monochrome
// coin-disc + ticker glyph from plain SVG shapes/text (just opacity, no
// filter) guarantees it looks identical on screen and in the exported PNG.
export const CoinGhostMark: React.FC<{ symbol: string }> = ({ symbol }) => {
    const ticker = symbol.slice(0, 5).toUpperCase();
    return (
        <svg className="sc-watermark-svg" viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
            <circle cx="120" cy="120" r="118" stroke="#ffffff" strokeWidth="2" fill="none" />
            <circle cx="120" cy="120" r="100" stroke="#ffffff" strokeWidth="1" fill="none" />
            {Array.from({ length: 24 }).map((_, i) => {
                const angle = (i * 360) / 24;
                const rad = (angle * Math.PI) / 180;
                const x1 = 120 + Math.cos(rad) * 108;
                const y1 = 120 + Math.sin(rad) * 108;
                const x2 = 120 + Math.cos(rad) * 118;
                const y2 = 120 + Math.sin(rad) * 118;
                return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ffffff" strokeWidth="1.5" />;
            })}
            <text
                x="120"
                y="132"
                textAnchor="middle"
                fontSize={ticker.length > 4 ? 34 : 44}
                fontWeight="800"
                fontFamily="'Syne', sans-serif"
                fill="#ffffff"
            >
                {ticker}
            </text>
        </svg>
    );
};

const ShareCard: React.FC<ShareCardProps> = ({ data, onClose }) => {
    const cardRef = useRef<HTMLDivElement>(null);
    const [busy, setBusy] = useState<'save' | 'copy' | null>(null);
    const [toast, setToast] = useState<string | null>(null);
    // Defaults to the user's last choice (falls back to "visible" the very
    // first time) so this doesn't reset to showing sensitive numbers again
    // on every share.
    const [hideAmounts, setHideAmounts] = useState<boolean>(() => {
        try {
            return localStorage.getItem(HIDE_AMOUNTS_KEY) === '1';
        } catch {
            return false;
        }
    });

    const toggleHideAmounts = () => {
        setHideAmounts((prev) => {
            const next = !prev;
            try {
                localStorage.setItem(HIDE_AMOUNTS_KEY, next ? '1' : '0');
            } catch {
                // localStorage unavailable — toggle still works for this session.
            }
            return next;
        });
    };

    const isProfit = data.pnlPct >= 0;
    const pnlPctText = `${isProfit ? '+' : ''}${data.pnlPct.toFixed(2)}%`;
    // "Sembunyikan" means these fields are dropped from the layout entirely
    // (including in the saved/copied image) — not just visually masked —
    // so no money figure ever leaves the device once the toggle is on.
    const showPnlUsd = !hideAmounts && !!data.pnlUsd;
    const visibleStats = (data.stats || []).filter((s) => !(hideAmounts && s.sensitive));

    const flashToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => setToast(null), 1800);
    };

    const captureCanvas = async () => {
        if (!cardRef.current) return null;

        // Swap every externally-hosted <img> (the coin logo, potentially
        // more later) to an inlined data: URL first so html2canvas never
        // has to deal with cross-origin bitmaps at all — see the comment on
        // toInlineDataUrl above for why this is necessary.
        const images = Array.from(cardRef.current.querySelectorAll('img'));
        const restores: Array<() => void> = [];
        await Promise.all(
            images.map(async (img) => {
                const src = img.getAttribute('src') || '';
                if (!/^https?:\/\//i.test(src)) return; // already inline/local, nothing to fix
                const dataUrl = await toInlineDataUrl(src);
                if (!dataUrl) return; // proxy failed — leave as-is, no worse than before
                await new Promise<void>((resolve) => {
                    const onDone = () => {
                        img.removeEventListener('load', onDone);
                        img.removeEventListener('error', onDone);
                        resolve();
                    };
                    img.addEventListener('load', onDone);
                    img.addEventListener('error', onDone);
                    img.src = dataUrl;
                });
                restores.push(() => {
                    img.src = src;
                });
            })
        );

        try {
            return await html2canvas(cardRef.current, {
                // Corners outside the rounded card: match the active theme so the exported PNG has no dark frame.
                backgroundColor: document.documentElement.getAttribute('data-theme') === 'light' ? '#eef0f5' : '#08090d',
                scale: 2,
                useCORS: true,
            });
        } finally {
            // Restore the original (network) src so the live modal keeps
            // behaving normally (re-render, cache reuse, etc.) after export.
            restores.forEach((restore) => restore());
        }
    };

    const handleSave = async () => {
        setBusy('save');
        try {
            const canvas = await captureCanvas();
            if (!canvas) return;
            const link = document.createElement('a');
            link.download = `fiqri-portfolio-${data.coin}-${Date.now()}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
            flashToast('Tersimpan ke perangkat');
        } catch {
            flashToast('Gagal menyimpan gambar');
        } finally {
            setBusy(null);
        }
    };

    const handleCopy = async () => {
        setBusy('copy');
        try {
            const canvas = await captureCanvas();
            if (!canvas) return;
            canvas.toBlob(async (blob) => {
                if (!blob) {
                    flashToast('Gagal menyalin gambar');
                    setBusy(null);
                    return;
                }
                try {
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                    flashToast('Gambar disalin ke clipboard');
                } catch {
                    flashToast('Browser tidak mendukung salin gambar');
                } finally {
                    setBusy(null);
                }
            }, 'image/png');
        } catch {
            flashToast('Gagal menyalin gambar');
            setBusy(null);
        }
    };

    return (
        <div className="share-modal-backdrop" onClick={onClose}>
            <div className="share-modal-inner" onClick={(e) => e.stopPropagation()}>
                <button className="share-modal-close" onClick={onClose} aria-label="Tutup">✕</button>

                <div className={`share-card ${isProfit ? 'acc-g' : 'acc-r'}`} ref={cardRef}>
                    <div className="sc-watermark" aria-hidden="true">
                        <CoinGhostMark symbol={data.coin} />
                    </div>

                    <div className="sc-content">
                        <div className="sc-brand">
                            <FiqriLogo />
                            <span className="sc-brand-name">Portfolio Terminal</span>
                            <span className={`sc-status ${data.status === 'OPEN' ? 'open' : 'closed'}`}>{data.status}</span>
                        </div>

                        <div className="sc-hero">
                            <div className={`sc-pnl-pct ${isProfit ? 'g' : 'r'} ${pnlPctText.length > 7 ? 'compact' : ''}`}>{pnlPctText}</div>
                            {showPnlUsd && (
                                <div className={`sc-pnl-usd ${isProfit ? 'g' : 'r'}`}>{data.pnlUsd}</div>
                            )}
                        </div>

                        <div className="sc-instrument">
                            <div className="sc-coin">{renderCoinSvg(data.coin, 34)}</div>
                            <div className="sc-instrument-text">
                                <span className="sc-pair">{data.pair}</span>
                                <div className="sc-pill-group">
                                    <span className={`sc-pill ${data.side === 'LONG' ? 'lng' : 'sht'}`}>{data.side}</span>
                                    <span className="sc-pill neutral">{data.leverage}</span>
                                    {data.marginType && <span className="sc-pill neutral">{data.marginType}</span>}
                                </div>
                            </div>
                        </div>

                        <div className="sc-price-row">
                            <div className="sc-price-box">
                                <span className="sc-price-lbl">Entry price</span>
                                <span className="sc-price-val">{data.entryPrice}</span>
                            </div>
                            <div className="sc-price-box">
                                <span className="sc-price-lbl">{data.exitLabel}</span>
                                <span className="sc-price-val">{data.exitPrice}</span>
                            </div>
                        </div>

                        {visibleStats.length > 0 && (
                            <div className="sc-stats-grid">
                                {visibleStats.map((s) => (
                                    <div className="sc-stat" key={s.label}>
                                        <span className="sc-stat-lbl">{s.label}</span>
                                        <span className="sc-stat-val">{s.value}</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="sc-footer">
                            <span className="sc-footer-lbl">{data.timestamp || new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                            <span className="sc-footer-tag">fiqri-portfolio.app</span>
                        </div>
                    </div>
                </div>

                <label className="share-privacy-toggle">
                    <input
                        type="checkbox"
                        checked={hideAmounts}
                        onChange={toggleHideAmounts}
                    />
                    <span className="share-privacy-switch" aria-hidden="true" />
                    <span className="share-privacy-label">Sembunyikan margin &amp; profit</span>
                </label>

                <div className="share-actions">
                    <button className="share-action-btn" onClick={handleSave} disabled={busy !== null}>
                        {busy === 'save' ? 'Menyimpan…' : '⭳ Save'}
                    </button>
                    <button className="share-action-btn" onClick={handleCopy} disabled={busy !== null}>
                        {busy === 'copy' ? 'Menyalin…' : '⧉ Copy'}
                    </button>
                </div>

                {toast && <div className="share-toast">{toast}</div>}
            </div>
        </div>
    );
};

export default ShareCard;
