// Notifications on phones and computers (Web Push), also when TreeFlow is closed. The app of the person who does something
// asks for them; who it is from is taken from the sign-in, and only people of the team can get one.
//   GET    /api/push          → { key } (the public key a device signs up with)
//   POST   /api/push/device   { sub, prefs: { task, comment, done, quiet }, zone } this device wants them (again: the new choices)
//   DELETE /api/push/device   { endpoint } no more
//   POST   /api/push/test     { endpoint } one to this device
//   POST   /api/push          { items: [{ to: [uid], kind: task | comment | done, task, title, text, n }] }
// At night (9 pm to 8 am where the device is) they are kept, and sent in the morning by the timer in wrangler.jsonc.
// Storage: push/<uid>/<device>, push-held/<uid>/<device>/<time>-<random>, and the keys, made once, in keys/push.
import { json, member } from "./video.js";
const KINDS = ["task", "comment", "done"], NIGHT = [21, 8], MAX_ITEMS = 20, MAX_DEVICES = 8;
// The browsers' own push services: nothing else is ever called
const HOSTS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/;
const enc = new TextEncoder();
const cut = (t, n) => { const c = [...String(t || "").replace(/\s+/g, " ").trim()]; return c.length > n ? c.slice(0, n - 1).join("") + "…" : c.join(""); };
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const bytes = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; parts.forEach((p) => { out.set(p, at); at += p.length; }); return out; };

export async function push(request, env, url) {
  if (!env.VIDEOS) return json({ why: "off" }, 404);
  const who = await member(request, env);
  if (!who) return json({ why: "signin" }, 403);
  const what = url.pathname.slice("/api/push".length), method = request.method;
  if (!what && method === "GET") return json({ key: (await keys(env)).pub });
  const d = await request.json().catch(() => null);
  if (!d || typeof d !== "object") return json({ why: "bad" }, 400);
  if (what === "/device" && method === "POST") {
    const s = d.sub || {}, k = s.keys || {}, p = d.prefs || {};
    let okKeys = false;
    try { okKeys = bytes(k.p256dh).length === 65 && bytes(k.auth).length === 16; } catch (_) {}
    if (!okKeys || !allowed(s.endpoint, env)) return json({ why: "device" }, 400);
    const at = await deviceKey(who.uid, s.endpoint), mine = await listAll(env, `push/${who.uid}/`);
    // The oldest ones make room (a browser that was cleaned leaves its device behind)
    const old = mine.filter((o) => o.key !== at).sort((a, b) => a.uploaded - b.uploaded).slice(0, Math.max(0, mine.length + 1 - MAX_DEVICES));
    if (old.length) await env.VIDEOS.delete(old.map((o) => o.key));
    await env.VIDEOS.put(at, JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, prefs: { task: p.task !== false, comment: p.comment !== false, done: p.done === true, quiet: p.quiet !== false }, zone: zoneOf(d.zone) }));
    return json({ ok: true });
  }
  if (what === "/device" && method === "DELETE") {
    await env.VIDEOS.delete(await deviceKey(who.uid, d.endpoint));
    return json({ ok: true });
  }
  if (what === "/test" && method === "POST") {
    const at = await deviceKey(who.uid, d.endpoint), o = await env.VIDEOS.get(at);
    if (!o) return json({ why: "device" }, 404);
    return json({ ok: await send(env, at, await o.json(), { title: "TreeFlow", body: "Notifications work on this device.", tag: "test" }, url.origin) });
  }
  if (!what && method === "POST") {
    const from = cut(who.people[who.uid], 40).split(" ")[0] || "Someone", jobs = [];
    for (const it of (Array.isArray(d.items) ? d.items : []).slice(0, MAX_ITEMS)) {
      if (!it || !KINDS.includes(it.kind) || !Array.isArray(it.to)) continue;
      const note = noteOf(it, from);
      [...new Set(it.to)].filter((u) => typeof u === "string" && u !== who.uid && Object.hasOwn(who.people, u)).forEach((u) => jobs.push(tell(env, u, it.kind, note, url.origin)));
    }
    const sent = (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
    return json({ sent });
  }
  return json({}, 405);
}

function noteOf(it, from) {
  const title = cut(it.title, 120), text = cut(it.text, 180), n = Math.max(1, Math.min(999, Number(it.n) || 1)), task = String(it.task || "").slice(0, 200);
  if (it.kind === "comment") return { title: `${from} on “${cut(title, 60)}”`, body: text, task, comments: true, tag: "comment-" + task };
  if (it.kind === "done") return { title: n > 1 ? `${from} finished ${n} tasks` : `${from} finished a task`, body: title, task, tag: "done-" + task };
  return { title: n > 1 ? `${n} new tasks from ${from}` : `New task from ${from}`, body: [title, text].filter(Boolean).join(" · "), task, tag: "task-" + task };
}

// To each device of this person that wants this kind; at night it waits. → how many were sent or kept
async function tell(env, uid, kind, note, site) {
  let n = 0;
  for (const { key } of await listAll(env, `push/${uid}/`)) {
    const o = await env.VIDEOS.get(key), dev = o && await o.json();
    if (!dev || !dev.prefs[kind]) continue;
    if (dev.prefs.quiet && isNight(dev.zone)) { await env.VIDEOS.put(`push-held/${key.slice(5)}/${Date.now()}-${crypto.randomUUID()}`, JSON.stringify({ ...note, site })); n++; }
    else if (await send(env, key, dev, note, site)) n++;
  }
  return n;
}
// Every 15 minutes: what was kept for devices where it is morning now. Many become one.
export async function morning(env) {
  if (!env.VIDEOS) return;
  const by = new Map();
  for (const { key } of await listAll(env, "push-held/")) { const at = "push/" + key.split("/").slice(1, 3).join("/"); by.set(at, [...(by.get(at) || []), key]); }
  for (const [at, held] of by) {
    const o = await env.VIDEOS.get(at), dev = o && await o.json();
    if (dev && dev.prefs.quiet && isNight(dev.zone)) continue;
    const notes = [];
    if (dev) for (const k of held.sort()) { const h = await env.VIDEOS.get(k); if (h) notes.push(await h.json()); }
    await env.VIDEOS.delete(held); // first, so that nothing comes twice
    if (notes.length > 3) await send(env, at, dev, { title: `${notes.length} new things in TreeFlow`, body: notes.slice(0, 3).map((x) => cut(x.title, 60)).join("\n") + "\n…", tag: "morning" }, notes[0].site);
    else for (const { site, ...note } of notes) await send(env, at, dev, note, site);
  }
}

const zoneOf = (z) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return typeof z === "string" ? z.slice(0, 60) : "Asia/Kolkata"; } catch (_) { return "Asia/Kolkata"; } };
export function isNight(zone, now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now));
  return h >= NIGHT[0] || h < NIGHT[1];
}
function allowed(endpoint, env) {
  if (env.PUSH_TEST && String(endpoint).startsWith(env.PUSH_TEST)) return true;
  try { const u = new URL(endpoint); return u.protocol === "https:" && !u.port && HOSTS.test(u.hostname) && String(endpoint).length < 1000; } catch (_) { return false; }
}
async function deviceKey(uid, endpoint) { return `push/${uid}/${b64(await crypto.subtle.digest("SHA-256", enc.encode(String(endpoint)))).slice(0, 32)}`; }
async function listAll(env, prefix) {
  const out = [];
  let cursor;
  do { const l = await env.VIDEOS.list({ prefix, cursor }); out.push(...l.objects); cursor = l.truncated ? l.cursor : null; } while (cursor);
  return out;
}

// ---------- sending ----------
const EC = { name: "ECDSA", namedCurve: "P-256" };
let ours = null;
async function keys(env) {
  if (ours) return ours;
  const at = "keys/push";
  if (!await env.VIDEOS.head(at)) {
    const pair = await crypto.subtle.generateKey(EC, true, ["sign", "verify"]);
    await env.VIDEOS.put(at, JSON.stringify({ jwk: await crypto.subtle.exportKey("jwk", pair.privateKey), pub: b64(await crypto.subtle.exportKey("raw", pair.publicKey)) }), { onlyIf: new Headers({ "If-None-Match": "*" }) }); // (whoever is first)
  }
  const { jwk, pub } = await (await env.VIDEOS.get(at)).json();
  return (ours = { pub, priv: await crypto.subtle.importKey("jwk", jwk, EC, false, ["sign"]) });
}
async function send(env, at, dev, note, site) {
  const { pub, priv } = await keys(env);
  const claims = { aud: new URL(dev.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site };
  const head = b64(enc.encode('{"typ":"JWT","alg":"ES256"}')) + "." + b64(enc.encode(JSON.stringify(claims)));
  const sig = b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, enc.encode(head)));
  const res = await fetch(dev.endpoint, { method: "POST", redirect: "manual", body: await seal(dev.keys, JSON.stringify(note)),
    headers: { Authorization: `vapid t=${head}.${sig}, k=${pub}`, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" } }).catch(() => null);
  if (res && (res.status === 404 || res.status === 410)) await env.VIDEOS.delete(at); // that device is gone
  if (res && !res.ok) console.log("push", res.status);
  return Boolean(res && res.ok);
}
// Only the device itself can read it (RFC 8291, aes128gcm)
export async function seal(to, text) {
  const DH = { name: "ECDH", namedCurve: "P-256" }, theirs = bytes(to.p256dh), salt = crypto.getRandomValues(new Uint8Array(16));
  const pair = await crypto.subtle.generateKey(DH, true, ["deriveBits"]), mine = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, DH, false, []) }, pair.privateKey, 256);
  const hkdf = async (secret, salt, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]), n * 8));
  const secret = await hkdf(shared, bytes(to.auth), join(enc.encode("WebPush: info\0"), theirs, mine), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(secret, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(secret, salt, enc.encode("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}
