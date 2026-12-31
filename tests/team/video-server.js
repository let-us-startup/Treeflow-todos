// The real server code for videos and attachments (worker/video.js, files.js), with storage in memory and a made-up Google AI. The sign-in is
// checked against the Firestore emulator. Used through serve (Playwright's routes) or listen (a real port).
const fs = require('fs'), path = require('path'), http = require('http');
const PUBLIC = path.resolve(__dirname, '../../public');
module.exports = async function videoServer() {
  // (as .mjs copies: there is no package.json that says they are modules)
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tf-worker-')); for (const f of ['video', 'files', 'cost', 'voice', 'push', 'claude', 'ask']) fs.writeFileSync(path.join(dir, f + '.mjs'), fs.readFileSync(path.resolve(__dirname, `../../worker/${f}.js`), 'utf8').replace(/"\.\/(video|cost|push|voice)\.js"/g, '"./$1.mjs"'));
  const w = { ...await import(path.join(dir, 'video.mjs')), ...await import(path.join(dir, 'files.mjs')), ...await import(path.join(dir, 'cost.mjs')), ...await import(path.join(dir, 'voice.mjs')), ...await import(path.join(dir, 'push.mjs')), ...await import(path.join(dir, 'claude.mjs')), ...await import(path.join(dir, 'ask.mjs')) }; fs.rmSync(dir, { recursive: true });
  const store = new Map(), ups = new Map(), log = []; let upN = 0, tagN = 0;
  const put = (k, buf, o = {}) => { store.set(k, { buf, at: new Date(), etag: 't' + (++tagN), ...o }); return obj(k); };
  const obj = (k, r) => { const x = store.get(k); if (!x) return null; const b = r ? x.buf.subarray(r.offset, r.offset + r.length) : x.buf; return { etag: x.etag, uploaded: x.at, size: x.buf.length, httpMetadata: x.httpMetadata, customMetadata: x.customMetadata, body: b, json: async () => JSON.parse(x.buf.toString()), arrayBuffer: async () => new Uint8Array(x.buf).buffer }; };
  const up = (id) => { if (!ups.has(id)) throw new Error('uploadPart: The specified multipart upload does not exist. (10024)'); return ups.get(id); };
  const multi = (k, id) => ({ uploadId: id, uploadPart: async (n, body) => { const u = up(id), b = Buffer.from(await new Response(body).arrayBuffer()); u.parts.set(n, b); return { etag: 'e' + n + '-' + b.length }; },
    complete: async (parts) => { const u = up(id), r = put(k, Buffer.concat(parts.map(p => { const b = u.parts.get(p.partNumber); if (p.etag !== 'e' + p.partNumber + '-' + b.length) throw new Error('etag'); return b; })), u.meta); ups.delete(id); return r; } });
  const VIDEOS = { createMultipartUpload: async (k, meta) => { const id = 'up/' + (++upN); ups.set(id, { meta, parts: new Map() }); return multi(k, id); }, resumeMultipartUpload: multi, head: async (k) => obj(k), get: async (k, o) => obj(k, o && o.range),
    put: async (k, v, o) => o && o.onlyIf && (o.onlyIf.etagMatches ? (store.get(k) || {}).etag !== o.onlyIf.etagMatches : store.has(k)) ? null : put(k, Buffer.from(await new Response(v).arrayBuffer()), o), list: async ({ prefix, cursor, include }) => { const all = [...store].filter(([k]) => k.startsWith(prefix)), at = Number(cursor || 0), to = at + 3; return { objects: all.slice(at, to).map(([key, x]) => ({ key, size: x.size || x.buf.length, uploaded: x.at, ...(include ? { customMetadata: x.customMetadata } : {}) })), truncated: to < all.length, cursor: String(to) }; }, // (small pages)
    delete: async (ks) => [].concat(ks).forEach(k => store.delete(k)) };
  // hold: waits before the first step; pause: waits after the first step; look: the answer for unclear steps
  const ai = { calls: [], fail: false, hold: null, pause: null, answer: null, look: null, polls: 0 }, realFetch = globalThis.fetch;
  const S = (step, time, sure = true, clear = true, said = '') => ({ step, time, sure, clear, said });
  const steps = [S('Add a pause button to the timer', '00:02'), S('Show the time left in the header', '00:05'), S('Play a sound when the time is up', '00:08'), S('add a pause button to the timer', '00:09'), S('Maybe change the colour later', '0:10', false)];
  globalThis.fetch = async (u, o = {}) => {
    u = String(u); if (!u.startsWith('http://ai')) return realFetch(u, o);
    const J = (d, h) => new Response(JSON.stringify(d), { headers: h }), say = (t) => ({ candidates: [{ content: { parts: [{ text: t }] } }], modelVersion: 'gemini-3.5-flash-lite', usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 300, thoughtsTokenCount: 100, promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 3500 }, { modality: 'TEXT', tokenCount: 500 }] } });
    const call = { u, method: o.method }; ai.calls.push(call);
    if (u.includes('/upload/')) return J({}, { 'x-goog-upload-url': 'http://ai/put' });
    if (u === 'http://ai/put') { ai.got = Buffer.from(await new Response(o.body).arrayBuffer()).length; return J({ file: { name: 'files/x', uri: 'http://ai/files/x' } }); }
    if (u.includes('latest:')) return new Response('{}', { status: 404 });
    if (/enerateContent/.test(u)) {
      call.body = JSON.parse(o.body); call.parts = call.body.contents[0].parts;
      if (ai.fail) return new Response('busy', { status: 503 });
      if (/a comment for a task/.test(JSON.stringify(call.parts))) { if (ai.hold) await ai.hold; return J(say(JSON.stringify({ text: ai.comment || '' }))); }
      if (/Make the list of subtasks/.test(JSON.stringify(call.parts))) { if (ai.hold) await ai.hold; return J(say(JSON.stringify({ subtasks: (ai.subs || []).map(x => (typeof x === 'string' ? { text: x, time: '' } : x)) }))); }
      if (/Write the task again/.test(JSON.stringify(call.parts))) { if (ai.hold) await ai.hold; return J(say(JSON.stringify(ai.refined || { title: '' }))); }
      if (/what a new task is/.test(JSON.stringify(call.parts))) { if (ai.hold) await ai.hold; return J(say(JSON.stringify(ai.voice || { title: '' }))); }
      if (u.includes(':generateContent')) return J(say(JSON.stringify({ steps: ai.look || [], brief: ai.lookBrief || undefined })));
      if (ai.hold) await ai.hold;
      const text = JSON.stringify({ title: ai.title || undefined, steps: ai.answer || steps, brief: ai.brief || undefined }), cut = text.indexOf('},') + 12, enc = new TextEncoder(), sse = (t) => enc.encode('data: ' + JSON.stringify(say(t)) + '\r\n\r\n');
      return new Response(new ReadableStream({ async start(c) { if (cut > 12) { c.enqueue(sse(text.slice(0, cut))); if (ai.pause) await ai.pause; c.enqueue(sse(text.slice(cut))); } else c.enqueue(sse(text)); c.close(); } }));
    }
    return J({ state: ++ai.polls > 1 ? 'ACTIVE' : 'PROCESSING' });
  };
  const step = { do: async (n, o, fn) => (fn || o)(), sleep: async (n) => { if (/^pictures/.test(n)) await new Promise(r => setTimeout(r, 200)); } };
  const env = { VIDEOS, GEMINI_KEY: 'test', GEMINI_URL: 'http://ai', FIRESTORE_URL: 'http://localhost:8080', VIDEO_STEPS: { create: async ({ params }) => { ai.job = (params.writing ? w.writeTask : w.writeSteps)(env, params, step).catch(e => console.log('FAIL job ' + e.stack)); } } };
  const ctl = { on: true, slow: 0, down: false, piece: 0 };
  // piece: a smaller piece size than the real 8 MB, so that small test videos have several
  const answer = async (method, url, headers, body) => {
    log.push(method + ' ' + url.pathname + (headers['x-ticket'] ? ' ticket' : ''));
    if (body && body.length) headers['content-length'] = String(body.length);
    Object.keys(headers).filter(k => k[0] === ':').forEach(k => delete headers[k]);
    if ((/\/part\//.test(url.pathname) || (/api\/file\//.test(url.pathname) && method === 'PUT')) && ctl.slow) await new Promise(r => setTimeout(r, ctl.slow));
    const res = await (/^\/api\/file/.test(url.pathname) ? w.files : url.pathname === '/api/cost' ? w.cost : /^\/api\/ask/.test(url.pathname) ? w.ask : url.pathname === '/api/voice' ? w.voice : url.pathname === '/api/subtasks' ? w.subtasks : url.pathname === '/api/refine' ? w.refine : url.pathname.startsWith('/api/writing/') ? w.writing : /^\/api\/claude/.test(url.pathname) ? w.claude : /^\/api\/push/.test(url.pathname) ? w.push : w.video)(new Request(url, { method, headers, body: body && body.length ? body : undefined }), ctl.on ? env : {}, url);
    let out = Buffer.from(await res.arrayBuffer());
    if (ctl.piece && /"part":/.test(out.toString('latin1', 0, 400))) out = Buffer.from(JSON.stringify({ ...JSON.parse(out), part: ctl.piece }));
    const h = Object.fromEntries(res.headers); if (h['content-length']) h['content-length'] = String(out.length);
    return { status: res.status, headers: h, body: out };
  };
  const serve = async (route) => { const q = route.request(); if (ctl.down) return route.abort(); const r = await answer(q.method(), new URL(q.url()), await q.allHeaders(), q.postDataBuffer()); await (ctl.down ? route.abort() : route.fulfill(r)).catch(() => {}); };
  const listen = (port) => new Promise(ok => http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', async () => {
    const u = new URL(q.url, 'http://localhost:' + port);
    try {
      if (/^\/api\/(video|file|cost|voice|subtasks|refine|writing|push|claude|ask)/.test(u.pathname)) { const a = await answer(q.method, u, { ...q.headers }, Buffer.concat(bits)); r.writeHead(a.status, a.headers); return r.end(a.body); }
      const f = path.join(PUBLIC, u.pathname === '/' ? 'index.html' : u.pathname); r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/json' }[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f));
    } catch (e) { if (!r.headersSent) r.writeHead(404); r.end(); }
  }); }).listen(port, ok));
  return { w, store, ups, ai, env, ctl, log, serve, listen, S };
};
