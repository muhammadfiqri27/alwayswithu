import { apiFetch, errorDetail, setAuthToken } from "./http";

export interface AuthStatus {
    authenticated: boolean;
    username: string | null;
}

export const authApi = {
    me: async (): Promise<AuthStatus> => {
        const res = await apiFetch("/api/auth/me");
        if (!res.ok) throw new Error(await errorDetail(res));
        return res.json();
    },

    login: async (username: string, password: string): Promise<AuthStatus> => {
        const res = await apiFetch("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ username, password }),
        });
        if (!res.ok) throw new Error(await errorDetail(res));
        const body = (await res.json()) as AuthStatus & { token: string };
        setAuthToken(body.token);
        return { authenticated: body.authenticated, username: body.username };
    },

    logout: async (): Promise<void> => {
        try {
            await apiFetch("/api/auth/logout", { method: "POST" });
        } finally {
            setAuthToken(null);
        }
    },
};
