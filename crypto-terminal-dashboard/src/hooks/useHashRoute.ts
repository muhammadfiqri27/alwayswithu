import { useEffect, useState } from "react";

/**
 * Minimal hash-based router (no extra dependency): "#/journal" -> "journal",
 * "#/trade" -> "trade", anything else -> "terminal". Hash routing also works when the built app is
 * served as static files without server-side rewrites.
 */
export type AppRoute = "terminal" | "trade" | "journal";

function parse(hash: string): AppRoute {
    const first = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
    return first === "journal" || first === "trade" ? first : "terminal";
}

export function useHashRoute(): AppRoute {
    const [route, setRoute] = useState<AppRoute>(() => parse(window.location.hash));

    useEffect(() => {
        const onChange = () => setRoute(parse(window.location.hash));
        window.addEventListener("hashchange", onChange);
        return () => window.removeEventListener("hashchange", onChange);
    }, []);

    return route;
}

export const routeHref = (route: AppRoute) => (route === "terminal" ? "#/" : `#/${route}`);
