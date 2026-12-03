/*
 * Service worker: only keeps the app SHELL (HTML, hashed JS/CSS, icons) so the dashboard opens fast
 * and can be installed on a phone. It never touches data:
 *   - cross-origin requests (the Cloudflare Worker API, OKX WebSocket/REST, fonts) are not intercepted;
 *   - anything with an Authorization header or an /api/ path is not intercepted;
 *   - only GET responses from this site's own origin are cached.
 * So balances, positions and the login token never end up in the cache. Bump VERSION to purge it.
 */
const VERSION = "v2";
const CACHE = `ctd-shell-${VERSION}`;
const SCOPE = self.registration.scope; // e.g. https://user.github.io/alwayswithu/

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["./", "manifest.webmanifest", "icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ctd-shell-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Same-origin, cacheable, and not an API/authenticated request. */
function shouldHandle(request) {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (request.headers.has("authorization")) return false;
  if (url.pathname.includes("/api/")) return false;
  return url.href.startsWith(SCOPE);
}

async function put(request, response) {
  if (!response || !response.ok || response.type !== "basic") return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
}

// Screener alert notifications (shown by the page through the service worker): a tap opens/focuses the dashboard.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(SCOPE));
      return open ? open.focus() : self.clients.openWindow(SCOPE);
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (!shouldHandle(request)) return;

  // Page loads: network first (a new deploy shows up right away), cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      // no-cache: revalidate with the server instead of trusting the browser's HTTP cache (GitHub Pages sends max-age=600).
      fetch(request, { cache: "no-cache" })
        .then((response) => {
          event.waitUntil(put(SCOPE, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(SCOPE)) || Response.error()),
    );
    return;
  }

  // Hashed build files and icons never change for a given URL: cache first.
  const { pathname } = new URL(request.url);
  if (pathname.includes("/assets/") || pathname.includes("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            event.waitUntil(put(request, response.clone()));
            return response;
          }),
      ),
    );
  }
});
