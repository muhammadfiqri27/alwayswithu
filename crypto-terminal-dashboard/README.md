# Crypto Terminal Dashboard (OKX, read-only)

Dashboard web statis (React + TypeScript + Vite) untuk memantau akun OKX dari laptop atau HP.
Tidak ada backend sendiri dan tidak ada database: semua data datang dari Cloudflare Worker
(`telegram-calculator-bot`) yang menandatangani request ke OKX memakai API key **read-only**.
Order tidak bisa dibuat, diubah, atau dibatalkan dari dashboard ini.

## Yang ditampilkan

Semua angka berasal dari OKX (lewat Worker), kecuali Macro Calendar yang berasal dari kalender ekonomi bot.

| Halaman | Isi |
| --- | --- |
| **Terminal → Ringkasan** | Portfolio overview (equity, unrealized/realized PnL, ROI, margin), Goal progress, Realized PnL curve, PnL calendar, Trading statistics |
| **Terminal → Posisi** | **Screener short** (koin perpetual USDT yang naik ≥ batas % dalam 15 menit atau RSI 15m/1H ≥ batas; pump juga dicek live tiap 10 detik oleh browser selama dashboard terbuka (harga langsung dari OKX, cadangan lewat Worker; berhenti saat tab tersembunyi), scan 5 menitan di Worker tetap jalan dan dikirim ke Telegram; batas RSI/pump dan on/off bisa diubah di kartu dan sama dengan `/screener` di bot; alert baru muncul sebagai toast di halaman mana pun, plus notifikasi browser opsional selama dashboard terbuka), Account risk (margin utilization, jarak ke likuidasi), Open positions, Active orders, Recent activity, Macro calendar |
| **Terminal → Riwayat** | Trading history (filter Profit/Loss/Long/Short, detail per trade, share card), lalu **Trading Journal** di bawahnya (kartu posisi tertutup yang ikut tema gelap/terang + ringkasan win rate/net PnL, tap kartu untuk share card) |
| **Kalkulator** | Hitung size/margin/SL/TP dari modal & risiko, dengan saldo dan harga live; rugi/untung sudah termasuk fee (tarif maker/taker akun OKX, masuk & SL pakai taker, TP pakai maker) dan likuidasi memakai tier margin OKX; kurs USDT/IDR ikut Indodax lewat Worker (toggle "Kurs live", mengetik kurs sendiri mematikannya); salin ringkasan. Di sebelahnya kartu **ATR**: harga dan ATR (default 14, pilih timeframe 5m sampai 1D) terisi dari OKX saat pair diganti, dihitung seperti TradingView (Wilder), bisa ditimpa manual dengan angka TradingView, dan menampilkan ATR dalam % plus level 1× sampai 3× ATR (alat bantu saja, tidak mengubah hitungan kalkulator). Posisi, order, risk, dan jurnal ada di tab Terminal |
| **Navbar** | Harga BTC live, wallet switcher (multi sub-akun), saldo, pencarian/filter pair, tema gelap/terang |

Catatan data:

- OKX hanya mengembalikan maksimal ±100 posisi tertutup terakhir. Statistik, kalender, dan kurva PnL dihitung dari data itu.
- **Realized PnL curve bukan equity akun.** Kurva = akumulasi PnL posisi yang sudah tutup. Deposit, withdraw, dan unrealized PnL tidak ikut karena OKX tidak menyediakan riwayat equity.
- Data akun di-poll tiap 5 detik (berhenti saat tab disembunyikan). Harga BTC memakai WebSocket publik OKX (tanpa key).
- Trading Journal menampilkan 24 kartu terbaru dulu, sisanya lewat kartu "Tampilkan lagi". Tombol "Sembunyikan $" menyembunyikan nominal USDT di kartu dan di gambar share; pilihannya hanya disimpan di perangkat ini (localStorage). Kartu tidak menyimpan apa pun di server.

## Yang sengaja dihapus

Fitur ini dulu bergantung pada backend + database `porto-tracker`, jadi tidak ada di versi web ini:

- Catatan per trade (jurnal teks), Plan vs Actual, exclude/ignore trade. (Trading Journal berbentuk kartu **tetap ada** karena hanya butuh riwayat posisi OKX.)
- Equity history harian (butuh snapshot di database)
- Notifikasi in-app, alert harga, alert rule, checklist trading
- Order ticket, tombol tutup posisi / batalkan order (order placement dinonaktifkan di Worker, balasan 403)
- Kartu CVD dan Funding Rate (butuh stream backend), mode data dummy
- Chart rencana entry/SL/TP di Kalkulator. Candle OKX diambil lewat IP Cloudflare milik Worker yang dipakai bersama, dan OKX sering membalas `50011 Too Many Requests`, jadi chart sering gagal dimuat. Perhitungan size/SL/TP tidak terpengaruh. Satu-satunya pemakaian candle yang tersisa adalah popover harga BTC (satu request saat dibuka, kegagalan ditangani dengan baik).

Catatan jurnal dan notifikasi trade tetap tersedia lewat bot Telegram (lihat `DASHBOARD.md` di repo bot).

## Arsitektur

```
Browser (GitHub Pages)
  ├─ HTTPS + Bearer token ─▶ Cloudflare Worker  /api/*  ── HMAC, key read-only ─▶ OKX REST
  └─ WebSocket publik ─────▶ OKX (hanya harga ticker, tanpa key)
```

- Browser hanya tahu URL Worker. Tidak ada kunci OKX di bundle.
- Login: username + password → token bertanda tangan HMAC (berlaku 7 hari, stateless).
- Kode: `src/services` (klien API + polling), `src/store` (Redux), `src/component/*` (UI), `src/style` (SCSS).

## Prasyarat

- Node.js 22+ dan npm
- Worker sudah ter-deploy dengan secret login dan key OKX read-only (langkah lengkap di `DASHBOARD.md` repo bot)
- Repo GitHub dengan **Settings → Pages → Source: GitHub Actions**

## Menjalankan lokal

```bash
cp .env.example .env        # isi VITE_API_BASE_URL (default: Worker lokal)
npm ci
npm run dev
```

Untuk Worker lokal, jalankan `npx wrangler dev` di repo bot. Secret lokal ditaruh di `.dev.vars` (sudah di-gitignore di repo bot, jangan pernah di-commit).

| Variabel build | Fungsi | Default |
| --- | --- | --- |
| `VITE_API_BASE_URL` | URL Worker | `http://127.0.0.1:8787` |
| `VITE_DEFAULT_WALLET_INDEX` | Wallet awal | `0` |
| `VITE_DEFAULT_INST_ID` | Instrumen pasar default (chip harga BTC, popover, candle) | `BTC-USDT-SWAP` |
| `VITE_BASE_PATH` | Prefix path untuk Pages (`/<repo>/`) | `/` |

Semua variabel `VITE_*` ikut masuk bundle yang publik. **Jangan isi secret di sini.**

## Deploy ke GitHub Pages

Workflow `.github/workflows/pages.yml` (di root repo) build dan publish otomatis setiap push ke `main` yang menyentuh `crypto-terminal-dashboard/**`.

1. Settings → Pages → Source: **GitHub Actions** (sekali saja).
2. Pastikan `DASH_ALLOWED_ORIGINS` di Worker berisi origin Pages, mis. `https://<user>.github.io` (origin saja, tanpa path).
3. Opsional: repository variable `WORKER_URL` untuk mengganti URL Worker default di workflow.
4. Push ke `main`, lalu cek tab Actions. Alamat: `https://<user>.github.io/<repo>/`.

Routing memakai hash (`#/calc`), jadi tidak perlu rewrite/404 fallback di Pages. Tautan lama `#/trade` membuka Kalkulator.

## Tampilan HP dan tablet

- ≥ 901px: tiga kolom (ringkasan, riwayat, posisi).
- ≤ 900px: satu kolom dengan tab **Ringkasan / Posisi / Riwayat** yang menempel di atas saat scroll. Semua tab tetap termuat, jadi polling dan baris yang sedang dibuka tidak hilang saat pindah tab.
- Navbar menyempit bertahap (≤ 1100, ≤ 900, ≤ 560px) dan popup BTC/wallet dipaku ke tepi layar agar tidak keluar dari layar.

## Install di HP (PWA)

Dashboard bisa dipasang ke layar utama dan terbuka layar penuh seperti aplikasi.

- **Android (Chrome):** buka dashboard, menu ⋮, lalu **Instal aplikasi** (atau Tambahkan ke layar utama).
- **iPhone (Safari):** buka dashboard, tombol Bagikan, lalu **Tambah ke Layar Utama**.

File yang terlibat: `public/manifest.webmanifest`, `public/icons/*` (dari logo di share card), `public/sw.js`, dan registrasinya di `src/main.tsx` (hanya build produksi). Service worker hanya menyimpan kerangka aplikasi (HTML, JS/CSS ber-hash, ikon) supaya cepat dibuka. Offline hanya kerangka yang tampil; data tetap live dari Worker. Setelah deploy baru, halaman memuat versi terbaru (HTML diambil dari jaringan dulu). Untuk membuang cache lama, naikkan `VERSION` di `public/sw.js`.

## Pertimbangan keamanan

- **Tidak ada secret di klien.** Bundle hanya berisi URL Worker. Jangan commit `.env`, `.dev.vars`, screenshot yang menampilkan saldo, atau data jurnal ke repo publik.
- **API key OKX wajib read-only** (tanpa izin Trade dan Withdraw). Allowlist IP di OKX tidak praktis karena Worker keluar dari IP Cloudflare yang berubah-ubah, jadi izin Read-only itulah pengamannya. Isi key lewat `npx wrangler secret put`, bukan lewat file atau chat.
- **Token disimpan di `localStorage`** supaya HP tetap login sampai kedaluwarsa. Konsekuensinya, XSS bisa mencuri token. Mitigasi yang ada: tidak ada sink HTML mentah (`innerHTML`, `dangerouslySetInnerHTML`, `eval`), React meng-escape output, `npm audit` bersih, dan sesi bisa dicabut semua sekaligus dengan mengganti `DASH_TOKEN_SECRET`. Token itu hanya memberi akses baca.
- **Brute-force login dibatasi** di Worker (5 gagal per IP, lalu terkunci 15 menit). Pakai password acak ≥ 16 karakter.
- **CORS dikunci** ke `DASH_ALLOWED_ORIGINS`. CORS bukan autentikasi; token tetap wajib di setiap request.
- **Halaman Pages itu publik** (siapa pun bisa membuka UI-nya), tetapi data akun hanya bisa diambil setelah login.
- **Permintaan ke pihak ketiga dari browser:** Google Fonts, ikon koin (jsDelivr, CoinCap, CryptoIcons, pencarian CoinGecko), dan `wsrv.nl` untuk share card. Yang terkirim hanya simbol koin dan IP browser, tidak ada data akun.
- **Service worker tidak menyentuh data:** hanya GET same-origin di bawah path aplikasi; request ke Worker/OKX (lintas origin), request ber-`Authorization`, dan path `/api/` tidak di-cache. Saldo, posisi, dan token login tidak pernah masuk cache.
- **Batasan yang diketahui:** GitHub Pages tidak bisa mengirim header keamanan (CSP, `frame-ancestors`). Bila perlu, tambahkan `<meta http-equiv="Content-Security-Policy">` di `index.html` setelah menguji ikon koin dan share card.
- **Share card** punya opsi sembunyikan nominal. Cek dulu sebelum membagikan gambarnya.

## Operasional

| Tugas | Langkah |
| --- | --- |
| Ganti password dashboard | `npx wrangler secret put DASH_PASSWORD` (di repo bot) |
| Cabut semua sesi / token | Ganti `DASH_TOKEN_SECRET` dengan string acak ≥ 32 karakter; semua orang harus login ulang |
| Rotasi key OKX | Buat key read-only baru → `wrangler secret put OKX_API_KEY` / `OKX_API_SECRET` / `OKX_API_PASSPHRASE` → hapus key lama di OKX |
| Tambah sub-akun | Isi slot 1–4: `OKX_API_KEY_n`, `OKX_API_SECRET_n`, `OKX_API_PASSPHRASE_n` (label opsional: `OKX_WALLET_LABELS`) |
| Ganti URL Worker | Set repository variable `WORKER_URL`, lalu jalankan ulang workflow |

## Troubleshooting

| Gejala | Penyebab umum |
| --- | --- |
| Login gagal "Failed to fetch" | Origin Pages belum ada di `DASH_ALLOWED_ORIGINS`, atau URL Worker salah |
| Tiba-tiba kembali ke halaman login | Token kedaluwarsa (7 hari) atau `DASH_TOKEN_SECRET` diganti |
| "Terlalu banyak percobaan gagal" | Terkunci 15 menit setelah 5 kali salah password |
| Wallet "error" / data kosong | OKX menolak key: key/secret/passphrase salah, izin kurang, atau key dibatasi IP (Worker tidak punya IP tetap) |
| Halaman Pages kosong / 404 | Pages Source belum "GitHub Actions", atau `VITE_BASE_PATH` tidak sama dengan nama repo |
| Angka kurva tidak sama dengan saldo | Kurva adalah akumulasi realized PnL, bukan equity (lihat catatan data) |

## Perintah

```bash
npm run dev       # server dev
npm run build     # type-check + build produksi ke dist/
npm run preview   # sajikan dist/ secara lokal
npm run lint      # ESLint (ada beberapa temuan lama no-explicit-any)
```
