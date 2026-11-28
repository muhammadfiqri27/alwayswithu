import { APP_CONFIG } from "../config/AppConfig";

/**
 * Shared fetch wrapper for every call to the Worker API:
 *  - sends the login token as `Authorization: Bearer ...` (no cookies, so no CSRF and no
 *    cross-site cookie problems when the dashboard lives on github.io)
 *  - broadcasts "auth:unauthorized" on 401 so the app can show the login page
 *
 * The token is stored in localStorage so the phone stays logged in until it expires (7 days).
 * It only grants what the Worker allows: read-only OKX data. Logging out removes it.
 */

export const API_BASE = APP_CONFIG.apiBaseUrl.replace(/\/$/, "");
export const AUTH_UNAUTHORIZED_EVENT = "auth:unauthorized";

const TOKEN_KEY = "ctd-auth-token";

export function getAuthToken(): string | null {
    try {
        return window.localStorage.getItem(TOKEN_KEY);
    } catch {
        return null;
    }
}

export function setAuthToken(token: string | null): void {
    try {
        if (token) window.localStorage.setItem(TOKEN_KEY, token);
        else window.localStorage.removeItem(TOKEN_KEY);
    } catch {
        /* storage unavailable — the session just won't survive a reload */
    }
}

/** fetch() against the Worker with the bearer token. `path` starts with "/api/...". */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const url = path.startsWith("http") ? path : `${API_BASE}${path}`;
    const headers = new Headers(init.headers);
    if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const token = getAuthToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(url, { ...init, headers });
    if (res.status === 401 && !path.startsWith("/api/auth/")) {
        setAuthToken(null);
        window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    }
    return res;
}

/** Extracts a readable message from an RFC 7807 / text error response. */
export async function errorDetail(res: Response): Promise<string> {
    const text = await res.text().catch(() => "");
    try {
        const body = JSON.parse(text);
        return body?.detail || body?.message || res.statusText || `HTTP ${res.status}`;
    } catch {
        return text || res.statusText || `HTTP ${res.status}`;
    }
}
