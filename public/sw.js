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

// ---------- videos on tasks: Android's Chrome uploads them by itself, also when TreeFlow is closed ----------
// Each piece's answer is kept with the job (the same storage as in index.html); when all are there, the upload is ended.
function videoJobs(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open("treeflow_videos", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("jobs", { keyPath: "task" }); r.result.createObjectStore("files"); };
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction("jobs", mode), got = fn(tx.objectStore("jobs"));
      tx.oncomplete = () => { r.result.close(); ok(got && got.result); };
      tx.onerror = () => { r.result.close(); no(tx.error); };
    };
  });
}
async function videoSent(event) {
  if (/^treeflow-files-/.test(event.registration.id)) return filesSent(event);
  const b = event.registration, id = (b.id.match(/^treeflow-video-([a-f0-9]{32})-/) || [])[1];
  if (!id) return;
  const parts = [];
  for (const rec of await b.matchAll()) {
    const res = await rec.responseReady.catch(() => null), n = Number((rec.request.url.match(/\/part\/(\d+)\//) || [])[1]);
    const d = res && res.ok ? await res.json().catch(() => null) : null;
    if (n && d && d.etag) parts.push({ n, etag: d.etag });
  }
  const job = (await videoJobs("readonly", (s) => s.getAll())).find((j) => j.id === id);
  if (!job) return;
  const all = [...(job.parts || []).filter((p) => !parts.some((x) => x.n === p.n)), ...parts].sort((x, y) => x.n - y.n);
  let done = false;
  if (all.length === Math.ceil(job.size / job.part)) {
    const res = await fetch(`/api/video/${id}/done`, { method: "POST", headers: { "Content-Type": "application/json", "X-Ticket": job.ticket }, body: JSON.stringify({ upload: job.upload, parts: all }) }).catch(() => null);
    done = Boolean(res && res.ok);
  }
  await videoJobs("readwrite", (s) => { const g = s.get(job.task); g.onsuccess = () => { if (g.result && g.result.id === id) s.put({ ...g.result, parts: all, bg: "", done: done || g.result.done }); }; });
  if (done && event.updateUI) await event.updateUI({ title: "Video uploaded" }).catch(() => {});
  await tellPages({ type: "tf-video", task: job.task });
}
// Attachments: one upload for several files; each one that arrived is marked (index.html does the rest when it opens)
async function filesSent(event) {
  const ids = [];
  for (const rec of await event.registration.matchAll()) {
    const res = await rec.responseReady.catch(() => null);
    if (res && res.ok) ids.push(rec.request.url.split("/").pop());
  }
  await new Promise((ok) => {
    const r = indexedDB.open("treeflow_files", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("jobs", { keyPath: "id" });
    r.onerror = ok;
    r.onsuccess = () => {
      const tx = r.result.transaction("jobs", "readwrite"), s = tx.objectStore("jobs"), g = s.getAll();
      g.onsuccess = () => g.result.filter((j) => j.bg === event.registration.id).forEach((j) => s.put({ ...j, bg: "", done: ids.includes(j.id) }));
      tx.oncomplete = tx.onerror = () => { r.result.close(); ok(); };
    };
  });
  if (event.updateUI) await event.updateUI({ title: ids.length === 1 ? "File uploaded" : "Files uploaded" }).catch(() => {});
  await tellPages({ type: "tf-files" });
}
["backgroundfetchsuccess", "backgroundfetchfail", "backgroundfetchabort"].forEach((t) => self.addEventListener(t, (event) => event.waitUntil(videoSent(event))));
self.addEventListener("backgroundfetchclick", (event) => event.waitUntil(self.clients.matchAll({ type: "window" }).then((w) => (w[0] ? w[0].focus() : self.clients.openWindow("/")))));

// ---------- notifications: worker/push.js sends them, a tap opens the task ----------
const BUTTONS = "actions" in Notification.prototype;
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data.json(); } catch (_) {}
  if (d.ask) event.waitUntil(tellPages({ type: "tf-asks" })); // (an open TreeFlow shows it at once)
  event.waitUntil(self.registration.showNotification(d.title || "TreeFlow", {
    body: d.body || "", tag: d.tag || "treeflow", renotify: true, icon: "/icons/icon-192.png", data: { task: d.task || "", ask: d.ask || "", comments: Boolean(d.comments), today: Boolean(d.today), team: Boolean(d.team), review: Boolean(d.review) },
    // What a teammate has done today can be muted right here (iPhones show no buttons: a tap leads to it there)
    ...(d.team && BUTTONS ? { actions: [{ action: "mute", title: "Mute team updates" }] } : {}),
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { task, ask, comments, today, team, review } = event.notification.data || {}, mute = event.action === "mute", alerts = mute || (team && !BUTTONS);
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: "window" }), page = pages.find((p) => p.visibilityState === "visible") || pages[0];
    if (!page) return self.clients.openWindow("/" + (alerts ? `?alerts=${mute ? "mute" : "team"}&about=${encodeURIComponent(task)}` : ask ? `?ask=${encodeURIComponent(ask)}` : task ? `?open=${encodeURIComponent(task)}${comments ? "&comments=1" : ""}` : today ? "?today=1" : review ? "?review=1" : ""));
    await page.focus().catch(() => {});
    if (alerts) page.postMessage({ type: "tf-alerts", mute, task });
    else if (ask) page.postMessage({ type: "tf-ask", ask });
    else if (task) page.postMessage({ type: "tf-open", task, comments });
    else if (today) page.postMessage({ type: "tf-today" });
    else if (review) page.postMessage({ type: "tf-review" });
  })());
});

function keepShared(file) {
  return new Promise((ok, no) => {
    const r = indexedDB.open("treeflow_picks", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("picks");
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction("picks", "readwrite");
      if (file && file.size) tx.objectStore("picks").put({ file, at: Date.now() }, "shared"); else tx.objectStore("picks").delete("shared");
      tx.oncomplete = () => { r.result.close(); ok(); };
      tx.onerror = tx.onabort = () => { r.result.close(); no(tx.error); };
    };
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Android's Share menu: the recording waits in the app's own storage (index.html: screenRec.shared) and the app opens with it
  if (req.method === "POST" && new URL(req.url).pathname === "/share-recording") {
    event.respondWith((async () => {
      try { await keepShared((await req.formData()).get("video")); } catch (_) {}
      return Response.redirect("/?shared=1", 303);
    })());
    return;
  }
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
