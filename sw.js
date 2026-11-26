/* Mi Aula service worker: lets the site install as a phone app and work offline.
   - Pages (navigations) and the version check: network first, so a new deploy shows up at once; the last copy is
     kept for offline use.
   - Scripts, styles, icons and Google Fonts: cache first. Scripts carry a ?v=<content hash> (tools/stamp-versions.js),
     so a changed file has a new URL and is fetched fresh; old versions are removed after each online page load.
   Change CACHE only if the caching rules themselves change. */
const CACHE = "mi-aula-v1";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

/* After a fresh page load: cache every script the page uses and drop scripts from older deploys. */
async function syncScripts(html) {
  const c = await caches.open(CACHE);
  const want = new Set([...html.matchAll(/<script src="([^"]+)"/g)].map((m) => new URL(m[1], self.registration.scope).href));
  for (const req of await c.keys()) if (/\.js\?v=/.test(req.url) && !want.has(req.url)) await c.delete(req);
  for (const url of want) if (!(await c.match(url))) { try { const r = await fetch(url); if (r.ok) await c.put(url, r); } catch (err) {} }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url), same = url.origin === self.location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !fonts) return;
  if (req.mode === "navigate" || (same && (url.pathname === new URL(self.registration.scope).pathname || url.pathname.endsWith("/index.html")))) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: "no-store" });
        if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put("./", copy.clone())).then(() => copy.text()).then(syncScripts)); }
        return res;
      } catch (err) {
        return (await caches.match("./")) || Response.error();
      }
    })());
    return;
  }
  if (same && url.pathname.endsWith("/sw.js")) return;
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok || res.type === "opaque") { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy))); }
    return res;
  })());
});
