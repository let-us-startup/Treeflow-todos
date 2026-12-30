// Files attached to tasks (team mode): kept in the same private storage as the videos. Only members of the team can use it.
//   PUT    /api/file/<id>        the file itself (Content-Type, X-File-Name); the app makes up the id → { ok }
//   GET    /api/file/<id>/link   → { url } (works for a few hours; ?dl=1 downloads it)
//   DELETE /api/file/<id>        (who added it, or the owner)
//   GET    /api/file-data/<id>/<until>/<signature> the file
// Needs in wrangler.jsonc: the VIDEOS bucket.
import { json, member, same, sendStored, sign, LINK_HOURS, TEAM } from "./video.js";
import { fileStopped } from "./push.js";
const MAX_FILE = 25 * 1024 * 1024;
const fileKey = (id) => `${TEAM}/file-${id}`;
// Only these are shown by the browser. Anything else could be a page with a script in it, which would run as TreeFlow: it is downloaded.
const SHOWN = /^(image\/(png|jpeg|gif|webp|avif|bmp)|application\/pdf|text\/plain|audio\/[\w.+-]+|video\/[\w.+-]+)$/;

export async function files(request, env, url) {
  if (!env.VIDEOS) return json({ why: "off" }, 404);
  const method = request.method, data = url.pathname.match(/^\/api\/file-data\/([a-f0-9]{32})\/(\d{10,16})\/([\w-]{43})$/);
  if (data) {
    const [, id, until, sig] = data;
    if (!same(await sign(env, "file " + id, until), sig) || Date.now() > Number(until)) return new Response(null, { status: 403 });
    return sendStored(request, env, fileKey(id), (head) => {
      const type = (head.httpMetadata || {}).contentType || "", show = SHOWN.test(type), name = (head.customMetadata || {}).name || "file";
      return { "Content-Type": show ? type + (type === "text/plain" ? "; charset=utf-8" : "") : "application/octet-stream",
        "Content-Disposition": `${show && !url.searchParams.has("dl") ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
        ...(type === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" }) }; // (Chrome can't show a PDF in a sandbox)
    });
  }
  const who = await member(request, env);
  if (!who) return json({ why: "signin" }, 403);
  const m = url.pathname.match(/^\/api\/file\/([a-f0-9]{32})(\/link)?$/);
  if (!m) return json({}, 404);
  const [, id, link] = m, head = await env.VIDEOS.head(fileKey(id)), by = head && (head.customMetadata || {}).by;
  if (link && method === "GET") {
    if (!head) return json({ why: "gone" }, 404);
    const until = Date.now() + LINK_HOURS * 3600000;
    return json({ url: `/api/file-data/${id}/${until}/${await sign(env, "file " + id, until)}` });
  }
  if (!link && method === "PUT") {
    const size = Number(request.headers.get("Content-Length")), type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (!(size > 0 && size <= MAX_FILE)) return json({ why: "size" }, 400);
    if (head) return by === who.uid ? json({ ok: true }) : json({ why: "taken" }, 409); // sent twice
    // The name comes encoded, and stays so: it goes into a header again
    const name = (request.headers.get("X-File-Name") || "").replace(/[^\w.%~-]/g, "").slice(0, 900).replace(/%.?$/, "");
    await env.VIDEOS.put(fileKey(id), request.body, { httpMetadata: { contentType: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream" }, customMetadata: { by: who.uid, name } });
    return json({ ok: true });
  }
  if (!link && method === "DELETE") {
    if (head && !who.owner && by !== who.uid) return json({ why: "not yours" }, 403);
    await env.VIDEOS.delete(fileKey(id));
    if (!head) await fileStopped(env, id);
    return json({ ok: true });
  }
  return json({}, 405);
}
