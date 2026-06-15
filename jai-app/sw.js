// ฮีลใจ service worker. Caches the static shell + offline crisis page.
// NEVER caches chat or API responses (sensitive + must be live).
const CACHE = "jai-static-v1";
const PRECACHE = ["/offline.html", "/logo.svg", "/favicon.ico"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Never touch chat/API/manifest — always go to network, never cache.
  if (/^\/(chat|api|interview|manifest)(?:[/?#]|$)/.test(url.pathname)) return;
  // Navigations: network-first, fall back to the offline crisis page.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline.html").then((r) => r || Response.error())));
    return;
  }
  // Static assets: cache-first.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
