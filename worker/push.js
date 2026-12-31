// Notifications on phones and computers (Web Push), also when TreeFlow is closed. The app of the person who does something
// asks for them; who it is from is taken from the sign-in, and only people of the team can get one.
//   GET    /api/push          → { key } (the public key a device signs up with)
//   POST   /api/push/device   { sub, prefs: { day, task, comment, status, team, quiet }, zone } this device wants them (again: the new choices)
//   DELETE /api/push/device   { endpoint } no more
//   POST   /api/push/test     { endpoint } one to this device
//   POST   /api/push/plan     { people: { uid: { "2026-01-31": { n, min, late, list: [titles] } } } } the coming days, for the one at 8 in the morning
//                              + tasks: { id: "start|due|repeat days|who did their part|day:who is done for that day" } (the open ones) and mine: { zone, list: { id: { time, on, days, set, title } }, off: [tasks they unfollowed], wake: { id: { at, title } } (hidden until then) }
//   POST   /api/push          { items: [{ to: [uid], may: [those of them who can have unfollowed it], kind: task | comment | like | status, task, title, text, n, list: [titles], wait: ["video:<id>" | "file:<id>"] }] }
//                              status: + { status: its new name, over: finished, part: only their part of it, note, by: [whose work it finished] }
//                              like: a 👍 on a comment (about: its id, text: its words), for whoever wrote it; the switch for comments is also for these
//                              or { kind: cheer, who: uid, day, done, left, task, title }: this person finished something. When that reaches a milestone of their day, the whole team hears it
//                              (wait: still being uploaded. The notification goes out when they are there, or after WAIT_MIN minutes without them.
//                              held: <task id>: nobody else can see that task until everything is uploaded, so it waits for as long as that takes)
//   POST   /api/push/held     { task, title, wait: [the same], lost } a new task that only its maker sees, because its files are on their way: reminds them when that takes long
//   POST   /api/push/share    { task } the others can see it now: what waited for it goes out
//   POST   /api/push/away     { endpoint, pending: ["video:<id>" | "write:<id>"], waiting: [the same], names: { id: name } } the app was minimized while AI prepares
//                              these tasks: when all are done, this device gets one "5 tasks to review". waiting: ready already. { endpoint, back: true }: it is open again
// At night (9 pm to 8 am where the device is) they are kept, and sent in the morning by the timer in wrangler.jsonc.
// Storage: push/<uid>/<device>, push-held/<uid>/<device>/<time>-<random>, push-plan, push-remind/<uid> (their reminders), push-reminded/<uid> (what rang), push-unfollow/<uid>, push-cheer/<uid> (the last milestone the team heard of), push-wait/<time>-<random> (waiting for an upload), push-hidden/<uid>/<task> (not shared yet), push-away/<uid>/<device> (minimized while AI works), and the keys, made once, in keys/push.
import { json, member, TEAM } from "./video.js";
import { writingKey } from "./voice.js";
const KINDS = ["task", "comment", "like", "status"], NIGHT = [21, 8], MAX_ITEMS = 20, MAX_DEVICES = 8, WAIT_MIN = 10, HELD_DAYS = 8;
// What the whole team hears about a person's day, each at most once a day: 0 = their first finished task, then how much of today's tasks is done, in %.
// (To change them, change this list. The words are in cheerWords.)
const MILESTONES = [0, 50, 100];
const wants = (dev, kind) => (kind === "like" ? Boolean(dev.prefs.comment) : kind === "status" || kind === "team" ? dev.prefs[kind] !== false : Boolean(dev.prefs[kind])); // (these two are on until someone turns them off)
// The browsers' own push services: nothing else is ever called
const HOSTS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/;
const enc = new TextEncoder();
export const cut = (t, n) => { const c = [...String(t || "").replace(/\s+/g, " ").trim()]; return c.length > n ? c.slice(0, n - 1).join("") + "…" : c.join(""); };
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
    const was = mine.some((o) => o.key === at) ? await (await env.VIDEOS.get(at)).json().catch(() => ({})) : {};
    // The oldest ones make room (a browser that was cleaned leaves its device behind)
    const old = mine.filter((o) => o.key !== at).sort((a, b) => a.uploaded - b.uploaded).slice(0, Math.max(0, mine.length + 1 - MAX_DEVICES));
    if (old.length) await env.VIDEOS.delete(old.map((o) => o.key));
    await env.VIDEOS.put(at, JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, ...(was.dayAt ? { dayAt: was.dayAt } : {}), prefs: { day: p.day !== false, task: p.task !== false, comment: p.comment !== false, status: p.status !== false, team: p.team !== false, quiet: p.quiet !== false }, zone: zoneOf(d.zone) }));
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
  if (what === "/away" && method === "POST") {
    const dev = await deviceKey(who.uid, d.endpoint), at = "push-away/" + dev.slice(5), ids = (l) => [...new Set(Array.isArray(l) ? l : [])].filter((x) => /^(video:[a-f0-9]{32}|write:[\w-]{1,80})$/.test(x)).slice(0, 100), pending = ids(d.pending);
    if (d.back || !pending.length) { await env.VIDEOS.delete(at); return json({ ok: true }); }
    if (!await env.VIDEOS.head(dev)) return json({ why: "device" }, 404);
    await env.VIDEOS.put(at, JSON.stringify({ at: Date.now(), pending, waiting: ids(d.waiting), names: Object.fromEntries(Object.entries(d.names || {}).slice(0, 200).map(([k, x]) => [String(k).slice(0, 90), cut(x, 60)])), site: url.origin }));
    return json({ ok: true });
  }
  if (what === "/plan" && method === "POST") {
    const people = {};
    for (const u of Object.keys(who.people)) {
      people[u] = {};
      for (const [day, x] of Object.entries((d.people && d.people[u]) || {}).slice(0, 20)) if (/^\d{4}-\d\d-\d\d$/.test(day) && x && x.n > 0) people[u][day] = { n: Math.min(999, Math.round(x.n)), min: Math.max(0, Math.min(99999, Math.round(x.min) || 0)), late: Math.max(0, Math.min(999, Math.round(x.late) || 0)), list: (Array.isArray(x.list) ? x.list : []).slice(0, 12).map((t) => cut(t, 60)) };
    }
    // (an app from before reminders sends no tasks: the last ones stay)
    let tasks = {};
    if (d.tasks && typeof d.tasks === "object") Object.entries(d.tasks).slice(0, 10000).forEach(([id, t]) => { if (id.length <= 200 && typeof t === "string" && t.length < 3000) tasks[id] = t; });
    else { const old = await env.VIDEOS.get("push-plan"); tasks = (old && (await old.json()).tasks) || {}; }
    await env.VIDEOS.put("push-plan", JSON.stringify({ site: url.origin, people, tasks }));
    if (d.mine && typeof d.mine === "object") {
      const list = {}, at = "push-remind/" + who.uid;
      for (const [id, r] of Object.entries(d.mine.list || {}).slice(0, 1000)) if (id.length <= 200 && r && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) && ["due", "daily", "days"].includes(r.on)) list[id] = { time: r.time, on: r.on, days: (Array.isArray(r.days) ? r.days : []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6), set: Number(r.set) || 0, title: cut(r.title, 120) };
      // Hidden tasks that come back, with a notification (an app from before sends none: the last ones stay)
      let wake = {};
      if (d.mine.wake && typeof d.mine.wake === "object") { for (const [id, x] of Object.entries(d.mine.wake).slice(0, 300)) if (id.length <= 200 && x && Number.isFinite(x.at) && x.at > 0 && x.at < 8e15) wake[id] = { at: x.at, title: cut(x.title, 120) }; }
      else { const was = await env.VIDEOS.get(at); wake = (was && (await was.json()).wake) || {}; }
      if (Object.keys(list).length || Object.keys(wake).length) await env.VIDEOS.put(at, JSON.stringify({ zone: zoneOf(d.mine.zone), list, wake })); else await env.VIDEOS.delete(at);
      if (Array.isArray(d.mine.off)) {
        const off = d.mine.off.filter((id) => typeof id === "string" && id.length <= 200).slice(0, 5000), to = "push-unfollow/" + who.uid;
        if (off.length) await env.VIDEOS.put(to, JSON.stringify(off)); else await env.VIDEOS.delete(to);
      }
    }
    return json({ ok: true });
  }
  if ((what === "/held" || what === "/share") && method === "POST") {
    const task = String(d.task || "").slice(0, 200), at = `push-hidden/${who.uid}/${encodeURIComponent(task)}`;
    if (!task) return json({ why: "bad" }, 400);
    if (what === "/share") {
      const h = await env.VIDEOS.get(at), now = h && await h.json();
      await env.VIDEOS.delete(at);
      for (const { key } of await listAll(env, "push-wait/")) {
        const o = await env.VIDEOS.get(key), x = o && await o.json();
        if (!x || x.held !== task || x.by !== who.uid) continue;
        await env.VIDEOS.delete(key); // first, so that it never comes twice
        const missing = await notThere(env, x.wait);
        for (const u of x.to) await tell(env, u, "task", { ...renamed(x, now), ...(missing.length ? { late: `${kindOf(missing)} still uploading` } : {}) }, x.site);
      }
      return json({ ok: true });
    }
    const o = await env.VIDEOS.get(at), was = o ? await o.json() : {};
    await env.VIDEOS.put(at, JSON.stringify({ at: was.at || Date.now(), told: was.told || 0, name: cut(d.title, 120), wait: waitIds(d.wait), lost: d.lost === true, site: url.origin }));
    return json({ ok: true });
  }
  if (!what && method === "POST") {
    const from = cut(who.people[who.uid], 40).split(" ")[0] || "Someone", jobs = [], told = {}, later = {}, items = (Array.isArray(d.items) ? d.items : []).slice(0, MAX_ITEMS), cheers = [], heard = new Map(); // told: how many devices of each person a given task reaches; later: the same, once its upload is there
    for (const it of items) if (it && it.kind === "cheer" && typeof it.who === "string" && Object.hasOwn(who.people, it.who)) { const c = await cheerOf(env, it, cut(who.people[it.who], 40).split(" ")[0] || "Someone"); if (c) cheers.push(c); }
    for (const it of items) {
      if (it && it.kind === "done") Object.assign(it, { kind: "status", over: true }); // (an app from before)
      if (!it || !KINDS.includes(it.kind) || !Array.isArray(it.to)) continue;
      const note = noteOf(it, from), may = it.kind !== "task" && Array.isArray(it.may) ? it.may : [], off = [];
      for (const u of new Set(may)) { const o = typeof u === "string" && Object.hasOwn(who.people, u) && await env.VIDEOS.get("push-unfollow/" + u); if (o && (await o.json()).includes(it.task)) off.push(u); }
      const to = [...new Set(it.to)].filter((u) => typeof u === "string" && u !== who.uid && !off.includes(u) && Object.hasOwn(who.people, u));
      const missing = it.kind === "task" && to.length ? await notThere(env, waitIds(it.wait)) : [];
      if (missing.length) {
        await env.VIDEOS.put(`push-wait/${Date.now()}-${crypto.randomUUID()}`, JSON.stringify({ by: who.uid, to, wait: missing, ...(typeof it.held === "string" && it.held ? { held: it.held.slice(0, 200) } : {}), note, name: cut(it.title, 120), site: url.origin }));
        for (const u of to) later[u] = (later[u] || 0) + await wanting(env, u, it.kind);
        continue;
      }
      // Finished, and a milestone with it: whoever follows the task hears both in one
      const cheer = it.kind === "status" && it.over && Array.isArray(it.by) ? cheers.find((c) => it.by.includes(c.who)) : null;
      if (cheer) to.forEach((u) => heard.set(u + " " + cheer.who, true));
      to.forEach((u) => jobs.push(tell(env, u, it.kind, cheer && u !== cheer.who ? { ...note, cheer: cheer.line } : note, url.origin).then((n) => { if (it.kind === "task") told[u] = (told[u] || 0) + n; return n; })));
    }
    for (const c of cheers) for (const u of Object.keys(who.people)) if (u !== who.uid && u !== c.who) jobs.push(tell(env, u, "team", c.note, url.origin, heard.has(u + " " + c.who)));
    const sent = (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
    return json({ sent, told, later });
  }
  return json({}, 405);
}

function noteOf(it, from) {
  const title = cut(it.title, 120), text = cut(it.text, 180), n = Math.max(1, Math.min(999, Number(it.n) || 1)), task = String(it.task || "").slice(0, 200);
  if (it.kind === "comment") return { title: `${from} on “${cut(title, 60)}”`, body: text, task, comments: true, tag: "comment-" + task };
  if (it.kind === "like") return { title: `${from} reacted 👍 to your comment`, body: [text, title].filter(Boolean).join("\n"), task, comments: true, tag: `like-${task}-${cut(it.about, 60)}` };
  // Several: every one by name, each on its own line
  const list = (Array.isArray(it.list) ? it.list : []).slice(0, 40).map((x) => cut(x, 60)).filter(Boolean);
  if (it.kind === "status") {
    const some = n > 1 ? `${n} tasks` : "a task", to = cut(it.status, 40), part = it.part ? "their part of " : "";
    return { title: it.over || !to ? `${from} finished ${part}${some}` : `${from} moved ${some} to ${to}`, body: n > 1 && list.length > 1 ? lines(list) : [title, it.over && to, cut(it.note, 60)].filter(Boolean).join(" · "), task, tag: "status-" + task };
  }
  return { title: n > 1 ? `${n} new tasks from ${from}` : `New task from ${from}`, body: n > 1 && list.length > 1 ? lines(list) : [title, text].filter(Boolean).join(" · "), task, tag: "task-" + task, n };
}
// A person's day has reached a milestone the team hasn't heard of yet: { who, line, note }. Two at once: the higher one. Never a lower one afterwards.
async function cheerOf(env, it, name) {
  const count = (x) => Math.max(0, Math.min(9999, Math.round(Number(x)) || 0)), done = count(it.done), left = count(it.left), day = String(it.day);
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const at = Math.max(...MILESTONES.filter((m) => m <= (done ? (100 * done) / (done + left) : 0))), key = "push-cheer/" + it.who, o = await env.VIDEOS.get(key), was = o ? await o.json() : {};
  if (!Number.isFinite(at) || (was.day === day && was.at >= at)) return null;
  await env.VIDEOS.put(key, JSON.stringify({ day, at })); // first, so that it never comes twice
  const line = cheerWords(name, at), task = String(it.task || "").slice(0, 200);
  // (At night only the last one is worth keeping until the morning)
  return { who: it.who, line, note: { title: line, body: cut(it.title, 120), task, team: true, tag: "team-" + it.who, eve: at === 100 ? `${name} finished all of yesterday's tasks` : "" } };
}
const cheerWords = (name, at) => (at === 100 ? `${name} finished all of today's tasks 🎉` : at === 50 ? `${name} is halfway through today's tasks` : at ? `${name} has done ${at}% of today's tasks` : `${name} finished their first task today`);
// As many as fit in one notification (about 4 KB in all)
function lines(list) {
  const out = [];
  let size = 0;
  for (const x of list) { size += enc.encode(x).length + 1; if (size > 2400) { out.push("…"); break; } out.push(x); }
  return out.join("\n");
}

// ---------- a task whose recording or files are still being uploaded ----------
const waitIds = (l) => [...new Set(Array.isArray(l) ? l : [])].filter((x) => /^(video|file):[a-f0-9]{32}$/.test(x)).slice(0, 40);
// (while it waited, AI may have given the task its real name)
const renamed = (x, h) => (h && h.name && x.note.n === 1 && x.note.task === x.held ? { ...x.note, body: h.name } : x.note);
const kindOf = (missing) => (missing.some((w) => w.startsWith("video:")) ? "Recording" : missing.length > 1 ? "Files" : "File");
// Which of them aren't in the storage yet. (A video that was stopped or deleted has no steps file either: nothing to wait for)
async function notThere(env, wait) {
  const out = [];
  for (const x of wait) {
    const [kind, id] = x.split(":");
    if (await env.VIDEOS.head(`${TEAM}/${kind === "file" ? "file-" : ""}${id}`) || (kind === "video" && !await env.VIDEOS.head(`${TEAM}/${id}.json`))) continue;
    out.push(x);
  }
  return out;
}
async function wanting(env, uid, kind) {
  let n = 0;
  for (const { key } of await listAll(env, `push/${uid}/`)) { const o = await env.VIDEOS.get(key); if (o && wants(await o.json(), kind)) n++; }
  return n;
}
// A file that was removed before it arrived
export async function fileStopped(env, id) {
  for (const { key } of await listAll(env, "push-wait/")) {
    const o = await env.VIDEOS.get(key), x = o && await o.json();
    if (x && x.wait.includes("file:" + id)) await env.VIDEOS.put(key, JSON.stringify({ ...x, wait: x.wait.filter((w) => w !== "file:" + id) }));
  }
}
// Every minute: what has arrived goes out. After WAIT_MIN minutes it goes out anyway and says so, and whoever is uploading hears that it isn't finished.
export async function arrived(env, now = new Date()) {
  if (!env.VIDEOS) return;
  let plan;
  // Finished or deleted since then? (Only a list that is newer than the task can tell)
  const over = async (task, at) => {
    if (plan === undefined) { const p = await env.VIDEOS.get("push-plan"); plan = p ? { at: Number(p.uploaded), ...await p.json() } : null; }
    return Boolean(plan && plan.at > at && plan.tasks && !Object.hasOwn(plan.tasks, task));
  };
  const hidden = new Map();
  for (const { key } of await listAll(env, "push-hidden/")) { const o = await env.VIDEOS.get(key), x = o && await o.json(); if (x) hidden.set(key, x); }
  for (const { key } of await listAll(env, "push-wait/")) {
    const o = await env.VIDEOS.get(key), x = o && await o.json(), at = Number(key.slice(10).split("-")[0]);
    if (!x) continue;
    // (more may have been added to a task that the others don't see yet; something of it may have got lost)
    const h = x.held && hidden.get(`push-hidden/${x.by}/${encodeURIComponent(x.held)}`);
    const missing = await notThere(env, h ? [...new Set([...x.wait, ...h.wait])] : x.wait);
    if (x.held ? (missing.length || (h && h.lost)) && now - at < HELD_DAYS * 86400000 : missing.length && now - at < WAIT_MIN * 60000) continue;
    await env.VIDEOS.delete(key); // first, so that it never comes twice
    if ((x.held && missing.length) || await over(x.note.task, at)) continue;
    const what = kindOf(missing);
    for (const u of x.to) await tell(env, u, "task", { ...renamed(x, h), ...(missing.length ? { late: `${what} still uploading` } : {}) }, x.site);
    if (missing.length) for (const { key: k } of await listAll(env, `push/${x.by}/`)) {
      const v = await env.VIDEOS.get(k);
      if (v) await sendOrHold(env, k, await v.json(), { title: `${what} not uploaded yet`, body: `${x.name}\nKeep TreeFlow open on the phone or computer you added ${what === "Files" ? "them" : "it"} from.`, task: x.note.task, tag: "upload-" + x.note.task, now: true }, x.site);
    }
  }
  // Whoever made a task that the others don't see yet hears it after WAIT_MIN minutes, and once more a day later
  for (const [key, x] of hidden) {
    const [, uid, id] = key.split("/"), task = decodeURIComponent(id), missing = await notThere(env, x.wait), min = (now - x.at) / 60000;
    if ((!missing.length && !x.lost) || min > HELD_DAYS * 1440 || await over(task, x.at)) { await env.VIDEOS.delete(key); continue; }
    if (min < (x.told ? 1440 : WAIT_MIN) || x.told > 1) continue;
    await env.VIDEOS.put(key, JSON.stringify({ ...x, told: x.told + 1 })); // first, so that it never comes twice
    const what = kindOf(missing), body = x.lost ? "Something couldn't be uploaded. Open the task to add it again, or share it without." : `${what} still uploading. Keep TreeFlow open on the phone or computer you added ${what === "Files" ? "them" : "it"} from.`;
    for (const { key: k } of await listAll(env, `push/${uid}/`)) { const v = await env.VIDEOS.get(k); if (v) await sendOrHold(env, k, await v.json(), { title: `Your team can't see “${cut(x.name, 60)}” yet`, body, task, tag: "upload-" + task, now: true }, x.site); }
  }
}

// Every minute: a device whose app was minimized or closed while AI prepared tasks. One notification, when all of them are done. One that takes
// more than AWAY_MIN minutes isn't waited for (as long as others are ready). It comes at night too: they made these tasks just now.
const AWAY_MIN = 10, AWAY_MAX = 60;
export async function aiDone(env, now = new Date()) {
  if (!env.VIDEOS) return;
  for (const { key } of await listAll(env, "push-away/")) {
    const o = await env.VIDEOS.get(key), x = o && await o.json(), [, uid, dev] = key.split("/");
    if (!x) continue;
    const list = await Promise.all(x.pending.map((id) => aiState(env, uid, id))), min = (now - x.at) / 60000;
    const ready = list.filter((s) => s.is === "ready"), failed = list.filter((s) => s.is === "failed").length;
    if (list.some((s) => s.is === "working") && min < (ready.length ? AWAY_MIN : AWAY_MAX)) continue;
    await env.VIDEOS.delete(key); // first, so that it never comes twice
    const d = await env.VIDEOS.get(`push/${uid}/${dev}`), n = ready.length + x.waiting.length;
    if (!d || !(ready.length || failed)) continue;
    const names = [...x.waiting.map((id) => x.names[id]), ...ready.map((s) => x.names[s.id] || cut(s.title, 60))].filter(Boolean), bad = failed ? `AI couldn't prepare ${failed} ${failed === 1 ? "task" : "tasks"}` : "";
    await sendOrHold(env, `push/${uid}/${dev}`, await d.json(), { title: !ready.length ? bad : n === 1 ? "Task ready for review" : `${n} tasks to review`, body: [lines(names), ready.length ? bad : ""].filter(Boolean).join("\n"), review: true, tag: "ai-ready", now: true }, x.site);
  }
}
// ready, failed, working, or off (stopped or deleted: nobody waits for it)
async function aiState(env, uid, id) {
  const video = id.startsWith("video:"), o = await env.VIDEOS.get(video ? `${TEAM}/${id.slice(6)}.json` : writingKey(uid, id.slice(6))), s = o && await o.json();
  if (!s) return { id, is: video ? "off" : "working" }; // (a voice recording can still be on its way)
  const is = s.state === "stopped" ? "off" : s.state === "ready" || (s.state === "looking" && s.late) ? "ready" : s.state === "failed" ? "failed" : "working";
  return { id, is, title: video ? s.title : s.data && s.data.title };
}

// To each device of this person that wants this kind; at night it waits. → how many were sent or kept
// heard: they follow the task, so a device that wants status changes has the milestone in that one already
export async function tell(env, uid, kind, { late, cheer, eve, ...note }, site, heard) {
  let n = 0; // (late and cheer: only true right now, not in the morning. eve: the title in the morning; empty: not then)
  for (const { key } of await listAll(env, `push/${uid}/`)) {
    const o = await env.VIDEOS.get(key), dev = o && await o.json();
    if (!dev || !wants(dev, kind) || (heard && wants(dev, "status"))) continue;
    const more = late || (cheer && wants(dev, "team") ? cheer : "");
    if (dev.prefs.quiet && isNight(dev.zone)) { if (eve === "") continue; await hold(env, key, { ...note, ...(eve ? { title: eve } : {}), site }); n++; }
    else if (await sendOrHold(env, key, dev, more ? { ...note, body: `${note.body}\n${more}` } : note, site)) n++;
  }
  return n;
}
// (-now: a reminder, it doesn't wait for the morning)
const hold = (env, key, note) => env.VIDEOS.put(`push-held/${key.slice(5)}/${Date.now()}-${crypto.randomUUID()}${note.now ? "-now" : ""}`, JSON.stringify(note));
// The push service didn't take it, but the device is still there: again with the timer, up to 8 times
async function sendOrHold(env, key, dev, note, site, tries = 0) {
  if (await send(env, key, dev, note, site)) return true;
  if (tries < 8 && await env.VIDEOS.head(key)) await hold(env, key, { ...note, site, tries: tries + 1 });
  return false;
}
// "8 tasks today · 5h planned", then "2 of them overdue" and their names. Once a day for each device, between 8 and 9 where it is
const time = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
const overdueLine = ({ n, late }) => (!late ? "" : late < n ? `${late} of them overdue\n` : n === 1 ? "It is overdue\n" : "All of them overdue\n");
async function today(env, now) {
  const o = await env.VIDEOS.get("push-plan"), plan = o && await o.json();
  if (!plan) return;
  for (const { key } of await listAll(env, "push/")) {
    const d = await env.VIDEOS.get(key), dev = d && await d.json();
    if (!dev || dev.prefs.day === false) continue;
    const at = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: dev.zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now).map((p) => [p.type, p.value]));
    const day = `${at.year}-${at.month}-${at.day}`, x = (plan.people[key.split("/")[1]] || {})[day];
    if (Number(at.hour) !== NIGHT[1] || dev.dayAt === day || !x) continue;
    await env.VIDEOS.put(key, JSON.stringify({ ...dev, dayAt: day })); // first, so that it never comes twice
    const more = x.n - x.list.length;
    await sendOrHold(env, key, dev, { title: `${x.n} task${x.n === 1 ? "" : "s"} today` + (x.min ? ` · ${time(x.min)} planned` : ""), body: overdueLine(x) + lines(x.list) + (more > 0 && x.list.length ? `\n+ ${more} more` : ""), today: true, tag: "today" }, plan.site);
  }
}
// They did their part, or are done for that day: nothing to tell
function isOver(task, uid, day) {
  const [, , , did, off] = String(task).split("|");
  return Boolean((did && did.split(",").includes(uid)) || (off && off.slice(0, 10) === day && (off.slice(11) === "*" || off.slice(11).split(",").includes(uid))));
}
// Does this reminder ring on this day? The task's dates say from when to when. (The app's remindDay has the same rule.)
export function rings(r, task, uid, day) {
  const [s, d, rep] = String(task).split("|"), wd = String(new Date(day + "T00:00:00Z").getUTCDay());
  if (isOver(task, uid, day)) return false;
  if (rep) return day >= d && rep.includes(wd);
  if (r.on === "due") return day === (d || s);
  return (!s || day >= s) && (!d || day <= d) && (r.on === "daily" || r.days.map(String).includes(wd));
}
// Every minute: the reminders whose time it is, to all devices of the one who set them, also at night: they chose the time.
// One that was missed (the timer skipped a minute) still comes up to 15 minutes later.
export async function remind(env, now = new Date()) {
  if (!env.VIDEOS) return;
  let plan = null;
  for (const { key } of await listAll(env, "push-remind/")) {
    const uid = key.slice(12), o = await env.VIDEOS.get(key), { zone, list, wake = {} } = o ? await o.json() : { list: {} }, due = [], when = new Map();
    for (let late = 0; o && late <= 15; late++) {
      const ms = Math.floor(now / 60000) * 60000 - late * 60000, at = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms).map((p) => [p.type, p.value]));
      when.set(`${at.hour}:${at.minute}`, { ms, day: `${at.year}-${at.month}-${at.day}` });
    }
    for (const [id, r] of Object.entries(list)) { const w = when.get(r.time); if (w && w.ms >= r.set) due.push({ id, r, day: w.day, key: id, mark: `${w.day} ${r.time}` }); }
    // Hidden until now: its own line in what rang, so that a reminder on the same task still comes
    for (const [id, x] of Object.entries(wake)) { const w = [...when.values()].find((m) => m.ms === Math.floor(x.at / 60000) * 60000); if (w) due.push({ id, r: x, day: w.day, wake: true, key: "wake:" + id, mark: `${w.day} ${x.at}` }); }
    if (!due.length) continue;
    if (!plan) { const p = await env.VIDEOS.get("push-plan"); plan = p ? await p.json() : {}; }
    if (!plan.people || !plan.people[uid] || !plan.tasks) continue; // no longer in the team
    const logAt = "push-reminded/" + uid, l = await env.VIDEOS.get(logAt), log = l ? await l.json() : {};
    const ring = due.filter(({ id, r, day, wake, key, mark }) => Object.hasOwn(plan.tasks, id) && log[key] !== mark && (wake ? !isOver(plan.tasks[id], uid, day) : rings(r, plan.tasks[id], uid, day)));
    if (!ring.length) continue;
    const old = new Date(now - 3 * 86400000).toISOString().slice(0, 10), next = Object.fromEntries(Object.entries(log).filter(([, x]) => x > old));
    ring.forEach(({ key, mark }) => { next[key] = mark; });
    await env.VIDEOS.put(logAt, JSON.stringify(next)); // first, so that it never comes twice
    const devices = await listAll(env, `push/${uid}/`);
    for (const { id, r, day, wake } of ring) {
      const d = plan.tasks[id].split("|")[1], on = d && new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
      const note = { title: `${wake ? "Back in your list" : "Reminder"}: ${r.title}`, body: !d ? "" : d === day ? "Due today" : d < day ? `Was due ${on}` : `Due ${on}`, task: id, tag: (wake ? "wake-" : "remind-") + id, now: true };
      for (const { key: k } of devices) { const v = await env.VIDEOS.get(k); if (v) await sendOrHold(env, k, await v.json(), note, plan.site); }
    }
  }
}
// Every 15 minutes: the day's tasks at 8, and what was kept for devices where it is morning now. Many become one.
export async function morning(env, now = new Date()) {
  if (!env.VIDEOS) return;
  await today(env, now).catch((err) => console.log("push day", String(err)));
  const by = new Map();
  for (const { key } of await listAll(env, "push-held/")) { const at = "push/" + key.split("/").slice(1, 3).join("/"); by.set(at, [...(by.get(at) || []), key]); }
  for (let [at, held] of by) {
    const o = await env.VIDEOS.get(at), dev = o && await o.json();
    if (dev && dev.prefs.quiet && isNight(dev.zone)) held = held.filter((k) => k.endsWith("-now"));
    if (!held.length) continue;
    let notes = [];
    if (dev) for (const k of held.sort()) { const h = await env.VIDEOS.get(k); if (h) notes.push(await h.json()); }
    await env.VIDEOS.delete(held); // first, so that nothing comes twice
    // The tasks: one that names them all. The rest: one by one, or together when there are many
    const given = notes.filter((x) => String(x.tag).startsWith("task-"));
    if (given.length > 1) notes = [{ ...given[0], title: `${given.reduce((n, x) => n + (x.n || 1), 0)} new tasks`, body: lines(given.flatMap((x) => x.body.split("\n"))) }, ...notes.filter((x) => !given.includes(x))];
    const tasks = notes.filter((x) => String(x.tag).startsWith("task-")), rest = notes.filter((x) => !tasks.includes(x));
    const all = rest.length > 3 ? [...tasks, { title: `${rest.length} new things in TreeFlow`, body: rest.slice(0, 3).map((x) => cut(x.title, 60)).join("\n") + "\n…", tag: "morning", site: rest[0].site }] : notes;
    for (const { site, tries, ...note } of all) await sendOrHold(env, at, dev, note, site, tries);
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
export async function listAll(env, prefix) {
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
