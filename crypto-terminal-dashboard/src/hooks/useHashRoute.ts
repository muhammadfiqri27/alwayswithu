import { useEffect, useState } from "react";

/**
 * Minimal hash-based router (no extra dependency): "#/calc" -> "calc" (the position calculator),
 * anything else -> "terminal". The old "#/trade" link still opens the calculator. Hash routing
 * also works when the built app is served as static files (GitHub Pages) without rewrites.
 */
export type AppRoute = "terminal" | "calc";

function parse(hash: string): AppRoute {
    const first = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
    return first === "calc" || first === "trade" ? "calc" : "terminal";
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
