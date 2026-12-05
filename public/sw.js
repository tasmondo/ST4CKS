/*
 * CR4TES service worker — explicit caching rules.
 *  - Never cached: /api/*, auth, admin, cross-origin requests (incl. Spotify), non-GET.
 *  - App shell & static build assets (/_next/static, /icons, fonts): cache-first (immutable).
 *  - Sleeve artwork (/artwork/*): stale-while-revalidate, bounded.
 *  - Demo audio (/demo-audio/*): cache-first only after it has been played once (range
 *    requests bypass the cache), bounded — so offline playback works for heard tracks.
 *  - Pages: network-first, fall back to cache, then /offline.
 */
const VERSION = "cr4tes-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const ART = `${VERSION}-art`;
const AUDIO = `${VERSION}-audio`;
const PRECACHE = ["/offline", "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") (await caches.open(name)).put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  const net = fetch(req)
    .then((res) => {
      if (res.ok) c.put(req, res.clone()).then(() => trim(name, max));
      return res;
    })
    .catch(() => hit);
  return hit || net;
}

async function networkFirstPage(req) {
  const c = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone()).then(() => trim(PAGES, 30));
    return res;
  } catch {
    return (await c.match(req)) || (await caches.match("/offline")) || new Response("Offline", { status: 503 });
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  if (p.startsWith("/api/") || p.startsWith("/admin") || p.startsWith("/auth")) return;
  if (p.startsWith("/_next/static/") || p.startsWith("/icons/") || /\.(woff2?|ttf)$/.test(p)) return e.respondWith(cacheFirst(req, STATIC));
  if (p.startsWith("/artwork/")) return e.respondWith(staleWhileRevalidate(req, ART, 300));
  if (p.startsWith("/demo-audio/")) {
    if (req.headers.has("range")) {
      // Serve a fully cached file for range requests if we have it; otherwise go to network.
      return e.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(req)));
    }
    return e.respondWith(
      cacheFirst(req, AUDIO).then((r) => {
        trim(AUDIO, 12);
        return r;
      }),
    );
  }
  if (req.mode === "navigate") return e.respondWith(networkFirstPage(req));
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "CACHE_AUDIO" && typeof e.data.url === "string" && e.data.url.startsWith("/demo-audio/")) {
    e.waitUntil(caches.open(AUDIO).then((c) => c.add(e.data.url)).then(() => trim(AUDIO, 12)));
  }
});
