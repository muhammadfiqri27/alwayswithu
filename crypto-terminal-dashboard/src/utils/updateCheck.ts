// An installed PWA is usually resumed from memory instead of reloaded, so it can keep running an old
// build for days after a deploy. This asks the server for the current index.html (bypassing every
// cache) whenever the app comes back to the foreground, and reloads once if the entry script changed.
// It only reads this site's own index.html; no API data and no token are involved.

const ENTRY = /\/assets\/index-[\w-]+\.js/;
const RELOAD_KEY = "ctd-update-reload-at";
const MIN_GAP_MS = 5 * 60_000; // never reload more than once per 5 minutes (guards against a stale CDN)
const POLL_MS = 10 * 60_000;

const entryOf = (text: string): string | null => ENTRY.exec(text)?.[0] ?? null;

function recentlyReloaded(): boolean {
    try {
        return Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < MIN_GAP_MS;
    } catch {
        return false;
    }
}

export function watchForNewBuild(baseUrl: string): void {
    const running = entryOf(document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src ?? "");
    if (!running) return;

    let busy = false;
    const check = async () => {
        if (busy || document.hidden || recentlyReloaded()) return;
        busy = true;
        try {
            const res = await fetch(baseUrl, { cache: "no-store" });
            if (!res.ok) return;
            const latest = entryOf(await res.text());
            if (latest && latest !== running) {
                try {
                    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
                } catch {
                    /* storage unavailable: the 5-minute guard simply does not apply */
                }
                location.reload();
            }
        } catch {
            /* offline or blocked: try again next time */
        } finally {
            busy = false;
        }
    };

    document.addEventListener("visibilitychange", () => void check());
    window.addEventListener("online", () => void check());
    setInterval(() => void check(), POLL_MS);
    void check();
}
