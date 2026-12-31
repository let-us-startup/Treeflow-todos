// Questions that belong to no task: written in Activity > Comments to one or more people. Only those people can read them (the team's own
// database can be read by everyone in the team, so they are kept here). The same people share one conversation.
//   GET    /api/ask?since=<ms>        → { at, more, list: [{ id, people: [uid], list: [{ id, by, at, text }] }] } this person's conversations that changed
//                                       since then; ask again with at. more: there are more to get right away
//   POST   /api/ask                   { to: [uid], id, text } → the conversation. The others get a notification (the switch for comments is also for these)
//   DELETE /api/ask/<conversation>/<message>  only who wrote it → the conversation
// Storage: ask/<conversation> (what was said), ask-of/<uid>/<conversation> (empty: whose it is, and when it changed), ask-old/<conversation>/<time> (the oldest messages of a very long one)
import { json, member } from "./video.js";
import { tell, listAll, cut } from "./push.js";
const PAGE = 20, KEEP = 500, OVERLAP = 5000; // (OVERLAP: two that change at the same moment are both found)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const idOf = async (people) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode([...people].sort().join("\n")))).subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
const read = async (env, id) => { const o = await env.VIDEOS.get("ask/" + id); return o ? { etag: o.etag, talk: await o.json() } : null; };

export async function ask(request, env, url) {
  if (!env.VIDEOS) return json({ why: "off" }, 404);
  const who = await member(request, env);
  if (!who) return json({ why: "signin" }, 403);
  const path = url.pathname.slice("/api/ask".length), method = request.method;
  if (!path && method === "GET") {
    const since = (Number(url.searchParams.get("since")) || 0) - OVERLAP, at = `ask-of/${who.uid}/`;
    const all = (await listAll(env, at)).map((o) => ({ id: o.key.slice(at.length), at: Number(o.uploaded) })).filter((o) => o.at >= since).sort((a, b) => a.at - b.at), page = all.slice(0, PAGE);
    const list = (await Promise.all(page.map(async ({ id }) => { const r = await read(env, id); return r && r.talk.people.includes(who.uid) ? r.talk : null; }))).filter(Boolean);
    return json({ at: page.length ? page[page.length - 1].at : Number(url.searchParams.get("since")) || 0, more: all.length > PAGE, list });
  }
  if (!path && method === "POST") {
    const d = await request.json().catch(() => null), text = d && typeof d.text === "string" ? d.text.trim().slice(0, 2000) : "";
    if (!text || !/^[a-f0-9]{32}$/.test(d.id) || !Array.isArray(d.to) || d.to.some((u) => typeof u !== "string")) return json({ why: "bad" }, 400);
    const to = [...new Set(d.to)].filter((u) => u !== who.uid).slice(0, 100), id = await idOf([who.uid, ...to]);
    // (someone who left the team stays in an old conversation, but nobody can start one with them)
    const here = to.filter((u) => Object.hasOwn(who.people, u));
    if (!here.length || (here.length < to.length && !await read(env, id))) return json({ why: "people" }, 400);
    const talk = await change(env, id, (t) => (t.list.some((m) => m.id === d.id) ? null : { ...t, list: [...t.list, { id: d.id, by: who.uid, at: Math.max(Date.now(), ...t.list.slice(-1).map((m) => m.at + 1)), text }] }), { id, people: [who.uid, ...to].sort(), list: [] });
    const from = cut(who.people[who.uid], 40).split(" ")[0] || "Someone", note = { title: `${from} wrote to you`, body: cut(text.replace(/ \[voice:[a-f0-9]{32}\]$/, ""), 180), ask: id, tag: "ask-" + id };
    await Promise.all(here.map((u) => tell(env, u, "comment", note, url.origin).catch((err) => console.log("ask", String(err))))); // (it is saved: a notification that fails doesn't undo that)
    return json(talk);
  }
  const m = /^\/([a-f0-9]{32})\/([a-f0-9]{32})$/.exec(path);
  if (m && method === "DELETE") {
    const r = await read(env, m[1]);
    if (!r || !r.talk.people.includes(who.uid)) return json({ why: "gone" }, 404);
    const x = r.talk.list.find((c) => c.id === m[2]);
    if (x && x.by !== who.uid) return json({ why: "not yours" }, 403);
    return json(await change(env, m[1], (t) => (t.list.some((c) => c.id === m[2]) ? { ...t, list: t.list.filter((c) => c.id !== m[2]) } : null), r.talk));
  }
  return json({}, 405);
}
// Two people can write at the same moment: saved only on top of what was read, otherwise again. go: the new conversation, or null when it is there already
async function change(env, id, go, empty) {
  for (let i = 0; i < 8; i++) {
    if (i) await wait(150 * i);
    const r = await read(env, id), was = r ? r.talk : empty;
    let next = go(was);
    if (next && next.list.length > KEEP) {
      const old = next.list.slice(0, KEEP / 2);
      await env.VIDEOS.put(`ask-old/${id}/${old[0].at}`, JSON.stringify(old));
      next = { ...next, list: next.list.slice(KEEP / 2) };
    }
    if (next && !await env.VIDEOS.put("ask/" + id, JSON.stringify(next), { onlyIf: r ? { etagMatches: r.etag } : new Headers({ "If-None-Match": "*" }) }).catch(() => null)) continue; // (or the storage was busy)
    const talk = next || was;
    for (const u of talk.people) await mark(env, u, id);
    return talk;
  }
  throw new Error("busy");
}
async function mark(env, uid, id) {
  for (let i = 0; ; i++) try { return await env.VIDEOS.put(`ask-of/${uid}/${id}`, ""); } catch (err) { if (i > 4) throw err; await wait(300 * (i + 1)); }
}
