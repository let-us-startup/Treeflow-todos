// The site's small server part. Everything that isn't listed here is the static site in ./public.
import { WorkflowEntrypoint } from "cloudflare:workers";
import preview from "./preview.js"; //              /api/preview…  link previews
import { video, writeSteps } from "./video.js"; // /api/video…    videos on tasks
import { files } from "./files.js"; //               /api/file…     attachments
import { voice, subtasks, refine, writing, writeTask } from "./voice.js"; // /api/voice  a task from what you say; /api/subtasks  from its description; /api/refine  the typed text, written clearly; /api/writing  the same for a task that exists already, in the background
import { push, morning, remind, arrived, aiDone } from "./push.js"; // /api/push…     notifications
import { claude } from "./claude.js"; //             /api/claude…   the tasks the owner gives to Claude
import { ask } from "./ask.js"; //                   /api/ask…      questions to people, without a task
import { cost } from "./cost.js"; //                 /api/cost      what it costs (owner)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const part = /^\/api\/video(-file)?(\/|$)/.test(url.pathname) ? video : /^\/api\/file(-data)?\//.test(url.pathname) ? files : url.pathname === "/api/cost" ? cost : /^\/api\/ask(\/|$)/.test(url.pathname) ? ask : url.pathname === "/api/voice" ? voice : url.pathname === "/api/subtasks" ? subtasks : url.pathname === "/api/refine" ? refine : url.pathname.startsWith("/api/writing/") ? writing : /^\/api\/push(\/|$)/.test(url.pathname) ? push : /^\/api\/claude(\/|$)/.test(url.pathname) ? claude : null;
    if (url.pathname === "/share-recording") return Response.redirect(url.origin + "/?shared=1", 303); // normally sw.js answers this itself (a recording from the phone's Share menu)
    if (!part) return preview.fetch(request, env, ctx);
    try { return await part(request, env, url); } catch (err) {
      console.log(url.pathname.slice(0, 11), String(err));
      return new Response('{"why":"error"}', { status: 500, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
  },
  // Every minute (wrangler.jsonc): reminders, notifications that waited for an upload, and "to review" when AI is done. Every 15 minutes: the day's tasks at 8, and notifications that waited for the morning
  scheduled(event, env, ctx) {
    const at = new Date(event.scheduledTime);
    ctx.waitUntil(remind(env, at).catch((err) => console.log("remind", String(err))));
    ctx.waitUntil(arrived(env, at).catch((err) => console.log("arrived", String(err))));
    ctx.waitUntil(aiDone(env, at).catch((err) => console.log("aiDone", String(err))));
    if (at.getUTCMinutes() % 15 === 0) ctx.waitUntil(morning(env));
  },
};

// The background job that writes a video's steps, or a task from a voice recording or typed text
export class VideoSteps extends WorkflowEntrypoint {
  run(event, step) { return (event.payload.writing ? writeTask : writeSteps)(this.env, event.payload, step); }
}
