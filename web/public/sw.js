// Only the static shell is cached. Account data and auth pages always require the server.
const CACHE = "ritm-v1"
const shell = ["/", "/icon.svg", "/ui.js", "/ui.css"]
self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(shell)).then(() => self.skipWaiting())
))
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("ritm-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
))
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin || e.request.method !== "GET" || url.search ||
      !(shell.includes(url.pathname) || url.pathname.startsWith("/assets/"))) return
  e.respondWith(fetch(e.request).then(response => {
    if (response.ok) {
      const copy = response.clone()
      caches.open(CACHE).then(cache => cache.put(e.request, copy))
    }
    return response
  }).catch(() => caches.match(e.request)))
})
