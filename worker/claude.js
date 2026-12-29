// Tasks the owner gives to Claude (team mode). The owner's app sends a copy of just those tasks; Claude reads it with a key and says how far it is.
// Claude can't see any other task, and can't change one.
//   The owner, with their sign-in:
//   GET    /api/claude          → { states: { id: { at, state, text, link, when } }, key: when it was made, or 0 }
//   PUT    /api/claude          { tasks: { id: { at, title, description, subs: [{ title, description, done }], status, due, hold } } } all of them, as they are now
//   POST   /api/claude/key      → { key } a new one, shown once (the old one stops working)
//   DELETE /api/claude/key      none any more
//   Claude, with the key in the header X-TreeFlow-Key:
//   GET    /api/claude/list     → { tasks: [{ id, title, description, subtasks, status, due, state, run, text }] } state: waiting | hold | work | live | rev | ask
//   POST   /api/claude/report   { id, state: "work" } → { run }, or 409 when another chat has it already
//   POST   /api/claude/report   { id, state: live | rev | ask, run, text, link } how it ended
// at = when the owner gave it: given again, an old report doesn't count any more. hold: its text changed since, and the owner hasn't agreed yet.
// Storage: claude/tasks, claude/state, claude/key (only the key's fingerprint).
import { json, member, same } from "./video.js";
const TASKS = "claude/tasks", STATE = "claude/state", KEY = "claude/key";
const MAX = 200, KEEP = 90 * 86400000, STUCK = 12 * 3600000; // a chat that started and never came back: another may take it after 12 hours
const cut = (t, n) => String(t || "").slice(0, n);
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const print = async (key) => b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
const read = async (env, at) => { const o = await env.VIDEOS.get(at); return o ? o.json() : null; };
const own = (o, id) => (o && Object.hasOwn(o, id) ? o[id] : null);

export async function claude(request, env, url) {
  if (!env.VIDEOS) return json({ why: "off" }, 404);
  const what = url.pathname.slice("/api/claude".length), method = request.method;
  if (what === "/list" || what === "/report") {
    const has = await read(env, KEY), key = request.headers.get("X-TreeFlow-Key") || "";
    if (!has || !key || key.length > 200 || !same(await print(key), has.print)) return json({ why: "key" }, 403);
    if (what === "/list" && method === "GET") return list(env);
    if (what === "/report" && method === "POST") return report(env, await request.json().catch(() => null));
    return json({}, 405);
  }
  const who = await member(request, env);
  if (!who) return json({ why: "signin" }, 403);
  if (!who.owner) return json({ why: "owner" }, 403);
  if (what === "/key" && method === "POST") {
    const key = "tfc_" + b64(crypto.getRandomValues(new Uint8Array(32)));
    await env.VIDEOS.put(KEY, JSON.stringify({ print: await print(key), at: Date.now() }));
    return json({ key });
  }
  if (what === "/key" && method === "DELETE") { await env.VIDEOS.delete(KEY); return json({ ok: true }); }
  if (what) return json({}, 404);
  if (method === "GET") {
    const all = (await read(env, STATE)) || {}, states = {};
    for (const [id, s] of Object.entries(all)) { const { run, ...rest } = s; states[id] = rest; }
    return json({ states, key: ((await read(env, KEY)) || {}).at || 0 });
  }
  if (method === "PUT") {
    const d = await request.json().catch(() => null), tasks = {};
    if (!d || !d.tasks || typeof d.tasks !== "object") return json({ why: "bad" }, 400);
    for (const [id, t] of Object.entries(d.tasks).slice(0, MAX)) {
      if (!t || id.length > 200 || !(t.at > 0)) continue;
      tasks[id] = { at: Number(t.at), title: cut(t.title, 20000), description: cut(t.description, 50000), status: cut(t.status, 100), due: /^\d{4}-\d\d-\d\d$/.test(t.due) ? t.due : "", hold: t.hold === true,
        subs: (Array.isArray(t.subs) ? t.subs : []).slice(0, 300).map((s) => ({ title: cut(s && s.title, 2000), description: cut(s && s.description, 20000), done: Boolean(s && s.done) })) };
    }
    await env.VIDEOS.put(TASKS, JSON.stringify(tasks));
    return json({ ok: true });
  }
  return json({}, 405);
}

const stateOf = (states, id, t) => { const s = own(states, id); return s && s.at === t.at ? s : null; };
async function list(env) {
  const tasks = (await read(env, TASKS)) || {}, states = (await read(env, STATE)) || {};
  return json({ tasks: Object.entries(tasks).map(([id, t]) => {
    const s = stateOf(states, id, t);
    if (!s && t.hold) return { id, title: t.title, state: "hold" }; // the new text isn't agreed: not shown
    return { id, title: t.title, description: t.description, subtasks: t.subs, status: t.status, due: t.due, state: s ? s.state : "waiting", ...(s ? { run: s.run, text: s.text, when: new Date(s.when).toISOString() } : {}) };
  }) });
}
async function report(env, d) {
  if (!d || typeof d.id !== "string" || !["work", "live", "rev", "ask"].includes(d.state)) return json({ why: "bad" }, 400);
  // Two chats at the same moment: only the first one's change is kept, the other looks again
  for (let tries = 0; tries < 8; tries++) {
    const t = own((await read(env, TASKS)) || {}, d.id);
    if (!t) return json({ why: "not given" }, 404);
    const o = await env.VIDEOS.get(STATE), states = o ? await o.json() : {}, s = stateOf(states, d.id, t), now = Date.now();
    const mine = s && typeof d.run === "string" && s.run === d.run;
    if (d.state === "work") {
      if (!s && t.hold) return json({ why: "hold" }, 409);
      if (s && !mine && !(s.state === "work" && now - s.when > STUCK)) return json({ why: "taken", state: s.state }, 409);
    } else if (!mine) return json({ why: "run" }, 409);
    const run = mine ? s.run : b64(crypto.getRandomValues(new Uint8Array(9)));
    const next = Object.fromEntries(Object.entries(states).filter(([, x]) => now - x.when < KEEP));
    Object.defineProperty(next, d.id, { enumerable: true, configurable: true, writable: true, value: { at: t.at, state: d.state, run, text: cut(d.text, 1500).trim(), link: /^https:\/\/claude\.ai\/[^\s"'<>]{1,500}$/.test(d.link) ? d.link : "", when: now } });
    if (await env.VIDEOS.put(STATE, JSON.stringify(next), { onlyIf: o ? { etagMatches: o.etag } : new Headers({ "If-None-Match": "*" }) })) return json({ ok: true, run });
  }
  return json({ why: "busy" }, 503);
}
