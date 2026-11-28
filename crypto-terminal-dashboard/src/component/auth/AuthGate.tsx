import { useCallback, useEffect, useState, type ReactNode } from "react";
import { authApi } from "../../services/authApi";
import { AUTH_UNAUTHORIZED_EVENT } from "../../services/http";
import LoginPage from "./LoginPage";
import { AuthContext } from "./authContext";

type State =
    | { kind: "checking" }
    | { kind: "anonymous"; reason?: string }
    | { kind: "authenticated"; username: string };

/**
 * Renders the app only for a logged-in session. Any 401 from the API (e.g.
 * session expired) drops back to the login page.
 */
function AuthGate({ children }: { children: ReactNode }) {
    const [state, setState] = useState<State>({ kind: "checking" });

    useEffect(() => {
        let cancelled = false;
        authApi.me()
            .then((s) => {
                if (cancelled) return;
                setState(s.authenticated && s.username
                    ? { kind: "authenticated", username: s.username }
                    : { kind: "anonymous" });
            })
            .catch(() => {
                if (!cancelled) setState({ kind: "anonymous", reason: "Server tidak bisa dihubungi. Cek koneksi internet atau coba lagi sebentar." });
            });

        const onUnauthorized = () => setState({ kind: "anonymous", reason: "Sesi berakhir — silakan login lagi." });
        window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
        return () => {
            cancelled = true;
            window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
        };
    }, []);

    const logout = useCallback(async () => {
        await authApi.logout().catch(() => undefined);
        setState({ kind: "anonymous" });
    }, []);

    if (state.kind === "checking") {
        return <div className="auth-checking" role="status">Memeriksa sesi…</div>;
    }
    if (state.kind === "anonymous") {
        return (
            <LoginPage
                notice={state.reason}
                onLoggedIn={(username) => setState({ kind: "authenticated", username })}
            />
        );
    }
    return (
        <AuthContext.Provider value={{ username: state.username, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export default AuthGate;
