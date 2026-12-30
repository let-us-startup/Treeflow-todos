// What running TreeFlow costs, for the owner (Team settings → Running cost). Estimates: the real bills are with the companies.
//   GET /api/cost → { months: [{ m: "2026-12", ai, recordings, voices, voiceAi, lists, listAi, refines, refineAi, storage, videos, files }], since, free }
//   (ai and storage in rupees; videos, files and free in bytes; since: the day the AI's use started being counted)
// Each answer of the AI leaves an empty note in the storage with what it used, so nothing has to be kept up to date.
import { json, member, TEAM } from "./video.js";
// Prices in dollars, December 2026: change them here. AI: per million tokens (ai.google.dev/gemini-api/docs/pricing)
const RATE = 95; // rupees for a dollar
const AI = { "3.5": { in: 0.3, audio: 0.3, out: 2.5 }, "3.1": { in: 0.25, audio: 0.5, out: 1.5 }, "2.5": { in: 0.1, audio: 0.3, out: 0.4 } };
const FREE = 10e9, PER_GB = 0.015; // a month (developers.cloudflare.com/r2/pricing)
const SINCE = "2026-12-27";
const START = "cost-";

export const dollars = (model, input, audio, out) => {
  const p = AI[(String(model).match(/\d+\.\d+/) || [])[0]] || AI["3.5"];
  return ((input - audio) * p.in + audio * p.audio + out * p.out) / 1e6;
};
// Never in the way of the steps themselves
export async function noteCost(env, id, answer) {
  const u = answer && answer.usageMetadata;
  if (!u) return;
  const n = (x) => Number(x) || 0, audio = (u.promptTokensDetails || []).filter((d) => d.modality === "AUDIO").reduce((a, d) => a + n(d.tokenCount), 0);
  const note = { id, model: String(answer.modelVersion || ""), in: String(n(u.promptTokenCount)), audio: String(audio), out: String(n(u.candidatesTokenCount) + n(u.thoughtsTokenCount)) };
  await env.VIDEOS.put(`${TEAM}/${START}${new Date().toISOString().slice(0, 7)}-${crypto.randomUUID()}`, "", { customMetadata: note }).catch(() => {});
}

export async function cost(request, env) {
  if (!env.VIDEOS) return json({ why: "off" }, 404);
  const who = await member(request, env);
  if (!who) return json({ why: "signin" }, 403);
  if (!who.owner) return json({ why: "owner" }, 403);
  if (request.method !== "GET") return json({}, 405);
  const costKey = `${TEAM}/${START}`, month = (d) => new Date(d).toISOString().slice(0, 7), months = new Map(), first = SINCE.slice(0, 7), now = month(Date.now());
  for (let m = first; m <= now; m = month(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1))) months.set(m, { m, ai: 0, ids: new Set(), voices: 0, voiceAi: 0, lists: 0, listAi: 0, refines: 0, refineAi: 0, videos: 0, files: 0 });
  await each(env, { prefix: costKey, include: ["customMetadata"] }, (o) => {
    const x = months.get(o.key.slice(costKey.length, costKey.length + 7)), c = o.customMetadata || {};
    if (!x) return;
    const paid = dollars(c.model, Number(c.in) || 0, Number(c.audio) || 0, Number(c.out) || 0);
    x.ai += paid;
    if (String(c.id).startsWith("voice-")) { x.voices++; x.voiceAi += paid; } else if (String(c.id).startsWith("subs-")) { x.lists++; x.listAi += paid; } else if (String(c.id).startsWith("refine-")) { x.refines++; x.refineAi += paid; } else x.ids.add(c.id);
  });
  // A month's storage: what is still there of all that was saved until its end
  await each(env, { prefix: TEAM + "/" }, (o) => {
    if (o.key.startsWith(costKey)) return;
    const from = month(o.uploaded), kind = o.key.startsWith(TEAM + "/file-") ? "files" : "videos";
    for (const x of months.values()) if (x.m >= from) x[kind] += o.size;
  });
  return json({ since: SINCE, free: FREE, months: [...months.values()].map(({ m, ai, ids, voices, voiceAi, lists, listAi, refines, refineAi, videos, files }) =>
    ({ m, ai: ai * RATE, recordings: ids.size, voices, voiceAi: voiceAi * RATE, lists, listAi: listAi * RATE, refines, refineAi: refineAi * RATE, storage: Math.max(0, videos + files - FREE) / 1e9 * PER_GB * RATE, videos, files })) });
}
async function each(env, what, fn) {
  let cursor;
  do {
    const page = await env.VIDEOS.list({ ...what, cursor });
    page.objects.forEach(fn);
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
}
