// The site's small server part: looks up a link's title and picture for the previews on tasks.
//   /api/preview/<encoded link>        → { ok, title, site, image: true|false }
//   /api/preview-image/<encoded link>  → that page's picture
// Everything else is the static site in ./public. Only the app's own pages may ask. The link is in the path (not
// after "?") because the app's offline cache keeps files by path.
const UA = "Mozilla/5.0 (compatible; LinkPreview/1.0)";
const MAX_HTML = 600 * 1024, MAX_IMAGE = 5 * 1024 * 1024, WAIT = 7000;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/api\/preview(-image)?\/(.+)$/);
    if (!m) return url.pathname.startsWith("/api/") ? json({ ok: false }, 404) : env.ASSETS.fetch(request);
    if (request.method !== "GET") return json({ ok: false }, 405);
    if (!fromApp(request, url)) return json({ ok: false }, 403);
    const cache = typeof caches !== "undefined" && caches.default, key = new Request(url.origin + url.pathname);
    const hit = cache && await cache.match(key);
    if (hit) return hit;
    let res;
    try {
      const link = publicUrl(decodeURIComponent(m[2]), url.hostname);
      res = !link ? json({ ok: false }, 400) : m[1] ? await sendImage(link, url.hostname) : await sendInfo(link, url.hostname);
    } catch (_) {
      res = m[1] ? new Response(null, { status: 404 }) : json({ ok: false }, 200, 600);
    }
    if (cache && res.status === 200) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};

function json(data, status = 200, age = 0) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": age ? `public, max-age=${age}` : "no-store" } });
}
function fromApp(request, url) {
  const site = request.headers.get("Sec-Fetch-Site");
  if (site) return site === "same-origin";
  try { return new URL(request.headers.get("Referer")).host === url.host; } catch (_) { return false; }
}

// A normal public web address, or null. Never this site itself, a bare IP address or a local name.
export function publicUrl(text, self) {
  let u;
  try { u = new URL(text); } catch (_) { return null; }
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password || text.length > 2000) return null;
  if (host === self || !host.includes(".") || host.startsWith("[") || /^[\d.]+$/.test(host)) return null;
  if (/\.(local|localhost|internal|lan|home|arpa|test|invalid)$/.test(host)) return null;
  u.hash = "";
  return u;
}

// Follows redirects itself, so each step is checked too
async function get(link, self, accept) {
  let u = link;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(u.href, { redirect: "manual", headers: { "User-Agent": UA, "Accept": accept, "Accept-Language": "en" }, signal: AbortSignal.timeout(WAIT) });
    if (res.status < 300 || res.status > 399) return { res, url: u };
    const to = res.headers.get("Location");
    u = to && publicUrl(new URL(to, u).href, self);
    if (!u) break;
  }
  throw new Error("no page");
}
// The first bytes of an answer; with whole = true, nothing if there are more than that
async function read(res, max, whole) {
  if (!res.body) return new Uint8Array(0);
  const parts = [], reader = res.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length;
    if (n >= max) { reader.cancel().catch(() => {}); if (whole) throw new Error("too big"); break; }
  }
  const out = new Uint8Array(n);
  let at = 0;
  parts.forEach((p) => { out.set(p, at); at += p.length; });
  return out;
}

const YOUTUBE = /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)$/;
async function lookUp(link, self) {
  // YouTube tells an app a video's title and picture directly
  if (YOUTUBE.test(link.hostname) && !/^\/?$/.test(link.pathname)) {
    try {
      const res = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(link.href), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(WAIT) });
      if (res.ok) { const d = await res.json(); return { title: clean(d.title), site: "YouTube", image: d.thumbnail_url || "", base: link }; }
    } catch (_) {}
  }
  const { res, url } = await get(link, self, "text/html,application/xhtml+xml");
  if (!res.ok || !/html/i.test(res.headers.get("Content-Type") || "")) throw new Error("not a page");
  // Sent to a login or "are you human" page: it says nothing about the link
  const wall = /(^|\/)(login|signin|sign-in|consent|captcha|challenge|checkpoint)(\/|\.|$)/i;
  if (wall.test(url.pathname) && !wall.test(link.pathname)) throw new Error("login");
  const bytes = await read(res, MAX_HTML);
  const named = (res.headers.get("Content-Type").match(/charset=["']?([\w-]+)/i) || new TextDecoder("latin1").decode(bytes.slice(0, 2048)).match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1];
  let text;
  try { text = new TextDecoder(named || "utf-8").decode(bytes); } catch (_) { text = new TextDecoder().decode(bytes); }
  return { ...readPage(text), base: url };
}

export function readPage(html) {
  const meta = {};
  for (const tag of html.match(/<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi) || []) {
    const at = {};
    for (const a of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) at[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4];
    const k = (at.property || at.name || "").toLowerCase();
    if (k && at.content && !(k in meta)) meta[k] = decode(at.content);
  }
  const t = html.match(/<title\b[^>]*>([^<]*)<\/title>/i);
  const site = clean(meta["og:site_name"]), title = clean(meta["og:title"] || meta["twitter:title"] || (t && decode(t[1])));
  return { title: title && title.toLowerCase() !== site.toLowerCase() ? title : "", site, image: meta["og:image:secure_url"] || meta["og:image"] || meta["og:image:url"] || meta["twitter:image"] || meta["twitter:image:src"] || "" };
}
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", middot: "·", bull: "•" };
function decode(s) {
  return s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (all, d, x, n) => {
    if (n) return NAMED[n.toLowerCase()] ?? all;
    const c = d ? Number(d) : parseInt(x, 16);
    return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : "";
  });
}
function clean(s) { return String(s || "").replace(/\s+/g, " ").trim().slice(0, 200); }

async function sendInfo(link, self) {
  const x = await lookUp(link, self);
  if (!x.title) return json({ ok: false }, 200, 3600);
  return json({ ok: true, title: x.title, site: x.site, image: Boolean(imageOf(x, self)) }, 200, 86400);
}
function imageOf(x, self) {
  if (!x.image) return null;
  try { return publicUrl(new URL(x.image, x.base).href, self); } catch (_) { return null; }
}
async function sendImage(link, self) {
  const src = imageOf(await lookUp(link, self), self);
  if (!src) return new Response(null, { status: 404 });
  const { res } = await get(src, self, "image/avif,image/webp,image/png,image/jpeg,image/gif");
  const type = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (!res.ok || !/^image\/(png|jpe?g|gif|webp|avif)$/.test(type)) return new Response(null, { status: 404 });
  const body = await read(res, MAX_IMAGE, true);
  return new Response(body, { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'", "Cache-Control": "public, max-age=604800" } });
}
