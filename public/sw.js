// TreeFlow service worker: makes the app open instantly, installable and usable offline.
// The app's own files come straight from the cache; a fresh copy is fetched in the background and,
// when it differs, the open page is told so it can offer a reload.
// The Firebase SDK files (versioned, never change) are cached up front.
const CACHE = "treeflow-v3";
const FILES = [
  "/",
  "/team.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];
const SDK_PREFIX = "https://www.gstatic.com/firebasejs/";
const SDK_FILES = ["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map((f) => SDK_PREFIX + "13.5.0/" + f);
// Files whose change means a new version of the app
const VERSIONED = new Set(["/", "/team.js"]);
// Left in the cache when a new version has been downloaded but the open page is still the old one.
// (A page that is still loading can miss a message, so it also looks for this.)
const UPDATE_MARK = "/__tf-update-ready";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES).then(() => Promise.all(SDK_FILES.map((u) => c.add(u).catch(() => {})))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function tellPages(msg) {
  const pages = await self.clients.matchAll({ type: "window" });
  pages.forEach((p) => p.postMessage(msg));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Firebase SDK: cache first (the URL includes the version).
  if (req.url.startsWith(SDK_PREFIX)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // link previews: the browser keeps those itself

  // Our own files: the cached copy right away, refreshed in the background (stale-while-revalidate).
  const key = req.mode === "navigate" ? "/" : url.pathname;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    const oldText = hit && VERSIONED.has(key) ? hit.clone().text() : null;
    const refresh = fetch(req, { cache: "no-cache" })
      .then(async (res) => {
        if (!res.ok || res.type === "opaqueredirect") return res;
        // A redirected response can't answer a page load from the cache (Safari refuses it): store a clean copy.
        const copy = res.redirected ? new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers: res.headers }) : res.clone();
        if (oldText) {
          const [before, after] = await Promise.all([oldText, res.clone().text()]);
          await cache.put(key, copy);
          if (before !== after) {
            await cache.put(UPDATE_MARK, new Response(String(Date.now())));
            tellPages({ type: "tf-update" });
          }
        } else {
          await cache.put(key, copy);
        }
        return res;
      })
      .catch(() => null);
    // Opening the page from the cache opens the newest version there is: nothing is pending any more.
    if (hit && key === "/") await cache.delete(UPDATE_MARK);
    if (hit) {
      event.waitUntil(refresh);
      return hit;
    }
    const res = await refresh;
    return res || (await cache.match(req, { ignoreSearch: true })) || Response.error();
  })());
});
