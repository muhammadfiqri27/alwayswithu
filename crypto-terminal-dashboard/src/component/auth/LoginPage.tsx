import { useState, type FormEvent } from "react";
import { authApi } from "../../services/authApi";
import "../../style/Login.scss";

interface Props {
    notice?: string;
    onLoggedIn: (username: string) => void;
}

function LoginPage({ notice, onLoggedIn }: Props) {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (!username.trim() || !password) {
            setError("Username dan password wajib diisi");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const s = await authApi.login(username.trim(), password);
            setPassword("");
            onLoggedIn(s.username ?? username.trim());
        } catch (err) {
            setError(err instanceof Error ? err.message : "Login gagal");
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="login-page">
            <form className="login-card" onSubmit={submit} noValidate>
                <div className="login-logo">Crypto<span> Terminal</span></div>
                <h1>Masuk</h1>
                {notice && <div className="login-notice" role="status">{notice}</div>}
                <label>
                    <span>Username</span>
                    <input autoFocus autoComplete="username" value={username}
                           onChange={(e) => setUsername(e.target.value)} maxLength={64} />
                </label>
                <label>
                    <span>Password</span>
                    <input type="password" autoComplete="current-password" value={password}
                           onChange={(e) => setPassword(e.target.value)} maxLength={128} />
                </label>
                {error && <div className="login-error" role="alert">{error}</div>}
                <button type="submit" disabled={busy}>{busy ? "Memproses…" : "Masuk"}</button>
                <p className="login-hint">Data OKX hanya dibaca (read-only). Sesi login berlaku 7 hari di perangkat ini.</p>
            </form>
        </main>
    );
}

export default LoginPage;
