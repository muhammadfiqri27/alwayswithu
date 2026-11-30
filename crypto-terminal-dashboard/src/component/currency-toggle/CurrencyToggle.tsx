import { useCurrency } from "../../currency/useCurrency";
import { showsIdr } from "../../currency/format";
import "../../style/CurrencyToggle.scss";

const OPTIONS = [
    { value: "idr", label: "IDR" },
    { value: "usd", label: "USD" },
] as const;

/** Two-way IDR/USD switch for every money amount in the app (and the Telegram bot: the choice is shared). */
function CurrencyToggle() {
    const { currency, setCurrency, kurs, money, kursState, sync } = useCurrency();

    let hint = currency === "idr" ? `Semua nominal tampil dalam Rupiah (kurs ${kurs !== null ? Math.round(kurs).toLocaleString("id-ID") : "—"}/USDT)` : "Semua nominal tampil dalam USD";
    if (currency === "idr" && !showsIdr(money)) hint = "Kurs USDT/IDR belum tersedia, nominal sementara tampil dalam USD";
    if (currency === "idr" && kursState === "error") hint += " · kurs live gagal, pakai angka terakhir";
    if (sync === "synced") hint += " · ikut dipakai bot Telegram";
    else if (sync === "local") hint += " · hanya di browser ini (ALLOWED_USER_IDS belum diisi di Worker)";
    else if (sync === "error") hint += " · gagal disimpan ke server, bot Telegram belum ikut berubah";

    return (
        <div className={`currency-toggle ${sync === "error" ? "has-error" : ""}`} role="group" aria-label="Mata uang tampilan" title={hint}>
            {OPTIONS.map((o) => (
                <button key={o.value} type="button" className={currency === o.value ? "active" : ""}
                        aria-pressed={currency === o.value} onClick={() => setCurrency(o.value)}>
                    {o.label}
                </button>
            ))}
        </div>
    );
}

export default CurrencyToggle;
