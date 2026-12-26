// A video on a task → steps → subtasks. The real server code (worker/video.js) runs here, with storage in memory and a
// made-up Google AI; the sign-in is checked against the Firestore emulator.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
const CLIP = path.resolve(__dirname, '../fixtures/clip.webm');
(async () => {
  const w = await import('data:text/javascript;base64,' + fs.readFileSync(path.resolve(__dirname, '../../worker/video.js')).toString('base64'));
  // ---- storage
  const store = new Map(), ups = new Map(); let upN = 0;
  const put = (k, buf, o = {}) => { store.set(k, { buf, ...o }); return obj(k); };
  const obj = (k, r) => { const x = store.get(k); if (!x) return null; const b = r ? x.buf.subarray(r.offset, r.offset + r.length) : x.buf; return { size: x.buf.length, httpMetadata: x.httpMetadata, customMetadata: x.customMetadata, body: b, json: async () => JSON.parse(x.buf.toString()) }; };
  const multi = (k, id) => ({ uploadId: id, uploadPart: async (n, body) => { const b = Buffer.from(await new Response(body).arrayBuffer()); ups.get(id).parts.set(n, b); return { etag: 'e' + n + '-' + b.length }; }, complete: async (parts) => put(k, Buffer.concat(parts.map(p => { const b = ups.get(id).parts.get(p.partNumber); if (p.etag !== 'e' + p.partNumber + '-' + b.length) throw new Error('etag'); return b; })), ups.get(id).meta) });
  const VIDEOS = { createMultipartUpload: async (k, meta) => { const id = 'up/' + (++upN); ups.set(id, { meta, parts: new Map() }); return multi(k, id); }, resumeMultipartUpload: multi, head: async (k) => obj(k), get: async (k, o) => obj(k, o && o.range), put: async (k, v, o) => put(k, Buffer.from(v), o), delete: async (ks) => [].concat(ks).forEach(k => store.delete(k)) };
  // ---- Google
  const ai = { calls: [], fail: false, hold: null, answer: null }, realFetch = fetch;
  const steps = [{ step: 'Add a pause button to the timer', time: '00:02', sure: true }, { step: 'Show the time left in the header', time: '00:05', sure: true }, { step: 'Play a sound when the time is up', time: '00:08', sure: true }, { step: 'add a pause button to the timer', time: '00:09', sure: true }, { step: 'Maybe change the colour later', time: '0:10', sure: false }];
  globalThis.fetch = async (u, o = {}) => {
    u = String(u); if (!u.startsWith('http://ai')) return realFetch(u, o);
    ai.calls.push({ u, o }); const J = (d, h) => new Response(JSON.stringify(d), { headers: h });
    if (u.includes('/upload/')) return J({}, { 'x-goog-upload-url': 'http://ai/put' });
    if (u === 'http://ai/put') { ai.got = Buffer.from(await new Response(o.body).arrayBuffer()).length; return J({ file: { name: 'files/x', uri: 'http://ai/files/x' } }); }
    if (u.includes('latest:generateContent')) return new Response('{}', { status: 404 });
    if (u.includes(':generateContent')) { if (ai.hold) await ai.hold; if (ai.fail) return new Response('busy', { status: 503 }); return J({ candidates: [{ content: { parts: [{ text: JSON.stringify({ steps: ai.answer || steps }) }] } }] }); }
    return J({ state: ++ai.polls > 1 ? 'ACTIVE' : 'PROCESSING' });
  };
  ai.polls = 0;
  const step = { do: async (n, o, fn) => (fn || o)(), sleep: async () => {} };
  const env = { VIDEOS, GEMINI_KEY: 'test', GEMINI_URL: 'http://ai', FIRESTORE_URL: 'http://localhost:8080', VIDEO_STEPS: { create: async ({ params }) => { ai.job = w.writeSteps(env, params, step); } } };
  let fromClient = [], on = true, slow = 0;
  const serve = async (route) => { const q = route.request(); fromClient.push(q.method() + ' ' + new URL(q.url()).pathname); if (slow && q.method() === 'PUT') await wait(slow); const u = new URL(q.url());
    const h = await q.allHeaders(), body = q.postDataBuffer(); if (body) h['content-length'] = String(body.length); Object.keys(h).filter(k => k[0] === ':').forEach(k => delete h[k]);
    const res = await w.video(new Request(u, { method: q.method(), headers: h, body: body || undefined }), on ? env : {}, u); await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }).catch(() => {}); };

  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B);
  // Not set up on the server: nothing to see
  const go = async (p, id) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(250); };
  await local(A, `[['Timer feature', null], ['Other', null], ['Box', null]].forEach(([t, parentId], i) => st.tasks.push({ id: t, title: t, parentId, completed: false, isFolder: t === 'Box', tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  await go(A, 'Timer feature'); ok(!(await A.$('[data-quick="video"]')), 'not set up: no ＋ Video');
  for (const p of [A, B]) { await p.context().route('**/api/video**', serve); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready)); }
  const add = (p) => p.locator('.focused-root-chips [data-quick="video"]'), card = (p) => p.locator('.focused-root-card .video-card'), ctext = async (p) => (await card(p).count()) ? (await card(p).innerText()).replace(/\s+/g, ' ').trim() : '';
  await go(A, 'Box'); ok(!(await add(A).count()), 'not on folders'); await go(A, 'Timer feature'); await until(() => add(A).count()); ok(await add(A).count() === 1, '＋ Video on the task'); await shot(A, 'video-1');
  const pick = async (p, file = CLIP) => { const c = p.waitForEvent('filechooser'); await p.evaluate(() => { const b = document.querySelector('.focused-root-chips [data-quick="video"]') || [...document.querySelectorAll('#pick-backdrop .pick-item')].find(x => /Replace/.test(x.textContent)); b.click(); }); await (await c).setFiles(file); };
  // ---- upload, then the steps come by themselves
  let free; ai.hold = new Promise(r => { free = r; }); slow = 700;
  await pick(A); ok(await until(async () => /Uploading/.test(await ctext(A))), 'uploading: ' + await ctext(A)); slow = 0;
  ok(await until(async () => /Writing the steps/.test(await ctext(A))), 'then writing: ' + await ctext(A)); ok(/Video · 0:12/.test(await ctext(A)) && await A.evaluate(() => /^data:image\/jpeg/.test(document.querySelector('.video-thumb img').src)), 'length and picture'); await shot(A, 'video-2');
  const vid = await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'Timer feature').video.id);
  ok(store.get('main/' + vid).buf.equals(fs.readFileSync(CLIP)) && ai.got === fs.statSync(CLIP).size, 'the whole video is kept, and sent to the AI'); await go(B, 'Timer feature'); ok(await until(async () => /Writing the steps/.test(await ctext(B))), 'the others see it too');
  free(); ai.hold = null; const S = '#steps-backdrop.open '; ok(await until(() => A.isVisible(S), 12000), 'the check opens by itself'); await wait(300); await shot(A, 'video-3');
  const body = JSON.parse(ai.calls.find(c => /3.5-flash-lite:generate/.test(c.u)).o.body); ok(body.contents[0].parts[0].videoMetadata.fps === 0.1 && ai.calls.some(c => c.o.method === 'DELETE' && /files\/x/.test(c.u)), "the next model when one is gone; Google's copy is deleted");
  ok(await A.innerText(S + '.modal-title') === '4 steps found' && await A.innerText(S + '.steps-yes') === 'Add 3 subtasks' && await A.locator(S + '[aria-checked="false"]').count() === 1, 'no doubles, "maybe" is not ticked'); ok(await until(async () => /4 steps found/.test(await ctext(B)), 9000) && !(await B.isVisible('#steps-backdrop')), 'the other person gets a Check button: ' + await ctext(B));
  await A.locator(S + 'textarea').nth(0).fill('Add a pause button'); await A.locator(S + '.video-tick').nth(2).tap(); ok(await A.innerText(S + '.steps-yes') === 'Add 2 subtasks', 'untick one');
  await A.locator(S + '.video-at').nth(1).tap(); ok(await until(() => A.evaluate(() => { const v = document.querySelector('#video-backdrop.open video'); return v && v.currentTime >= 5 && v.currentTime < 8; })), 'listen to one before adding it'); await A.tap('#video-backdrop [aria-label="Close"]'); ok(await A.isVisible(S), 'back at the steps');
  await A.tap(S + '.steps-no'); ok(!(await A.isVisible('#steps-backdrop')) && /4 steps found/.test(await ctext(A)), 'Cancel: still there to check later'); await A.tap('.video-check'); await A.locator(S + 'textarea').nth(0).fill('Add a pause button'); await A.locator(S + '.video-tick').nth(2).tap(); await A.tap(S + '.steps-yes'); await wait(400);
  const kids = (p) => p.$$eval('#task-output .task-row', rows => rows.map(r => r.querySelector('.task-title-btn').textContent.trim() + '@' + (r.querySelector('.video-at') || {}).textContent).join(' | ')); ok(await until(async () => await kids(B) === 'Add a pause button@▶ 0:02 | Show the time left in the header@▶ 0:05'), 'subtasks, for everyone: ' + await kids(B)); ok(/2 steps added/.test(await ctext(A)), await ctext(A)); await shot(A, 'video-4');
  // ---- playing
  const chips = (p) => p.locator('#task-output .video-at'); await until(async () => await chips(B).count() === 2); await chips(B).nth(1).tap(); const V = '#video-backdrop.open '; ok(await until(() => B.evaluate(() => { const v = document.querySelector('#video-backdrop.open video'); return v && v.currentTime >= 5 && v.currentTime < 9; })), '▶ 0:05 plays from there'); await wait(300); ok(/Show the time left/.test(await B.innerText(V + '.video-step.now')), 'its step is marked'); await shot(B, 'video-5');
  await B.locator(V + '.video-at').first().tap(); await wait(500); ok(await B.evaluate(() => document.querySelector('#video-backdrop video').currentTime < 5), 'a tap on another step goes there');
  await B.locator(V + '.task-checkbox').first().tap(); await wait(300); ok(await B.isVisible('#pick-backdrop.open'), 'its status can be set while watching'); await B.locator('#pick-backdrop .pick-item').filter({ hasText: /^\W*(Done|Closed|Completed)/ }).first().tap(); ok(await until(() => B.isVisible(V + '.video-step.done')), 'ticked off in the list'); await B.tap(V + '[aria-label="Close"]'); ok(await B.evaluate(() => !document.querySelector('#video-backdrop video').getAttribute('src')), 'closing stops it');
  // ---- who may do what
  const call = (p, m, path, b) => p.evaluate(([m, path, b]) => window.__tfTeam.videoCall(m, path, b), [m, path, b]); ok((await call(B, 'DELETE', '/' + vid)).why === 'not yours', "a member can't delete someone else's video");
  const raw = (path, h) => w.video(new Request('http://x' + path, { headers: h || {} }), env, new URL('http://x' + path)); ok((await raw(`/api/video/${vid}/link`)).status === 403 && (await raw(`/api/video/${vid}/link`, { authorization: 'Bearer a.b.c' })).status === 403, 'nobody without a sign-in');
  const link = (await call(B, 'GET', `/${vid}/link`)).url; ok((await raw(link)).status === 200 && (await raw(link.slice(0, -2) + (link.endsWith('AA') ? 'BB' : 'AA'))).status === 403 && (await raw(link.replace(/\/(\d+)\//, (m, n) => `/${+n + 1}/`))).status === 403, 'a changed link is refused'); const part = await raw(link, { range: 'bytes=10-19' }); ok(part.status === 206 && (await part.arrayBuffer()).byteLength === 10 && /^bytes 10-19\//.test(part.headers.get('content-range')), 'parts of the video');
  await A.evaluate(async () => { const T = window.__tfTeam; await T.fb.updateDoc(T.teamRef, { invites: T.fb.arrayUnion('new@test.dev') }); });
  ok((await call(B, 'POST', '', { type: 'text/html', size: 5 })).why === 'type' && (await call(B, 'POST', '', { type: 'video/mp4', size: 400 * 1048576 })).why === 'size', 'only videos, up to 300 MB');
  // ---- it goes wrong, then again
  ai.fail = true; await go(B, 'Other'); await until(() => add(B).count()); await pick(B); ok(await until(async () => /couldn't be written/.test(await ctext(B)), 12000), 'the AI fails: ' + await ctext(B)); ai.fail = false; ai.answer = []; await B.tap('.video-again'); ok(await until(async () => /No steps heard/.test(await ctext(B)), 12000), 'nothing said: ' + await ctext(B)); await shot(B, 'video-6'); ai.answer = null;
  const v2 = await B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'Other').video.id); await B.tap('.video-more'); await wait(200); await pick(B); ok(await until(() => B.isVisible('#steps-backdrop.open'), 15000), 'Replace: new steps'); await B.tap('#steps-backdrop .steps-no'); ok(await until(() => !store.has('main/' + v2)), 'the old one is gone from storage');
  await B.tap('.video-more'); await wait(200); await B.locator('#pick-backdrop .pick-item').filter({ hasText: 'Delete the video' }).tap(); await wait(200); await B.locator('#pick-backdrop .pick-item').filter({ hasText: 'Delete the video' }).tap(); ok(await until(() => add(B).count()) && ![...store.keys()].some(k => !k.includes(vid)), 'deleted: only the first is left'); await until(() => A.evaluate(() => !window.TreeFlowApp.getState().tasks.find(t => t.id === 'Other').video));
  // stopping an upload
  slow = 3000; await pick(B); await until(async () => /Uploading/.test(await ctext(B))); await B.tap('.video-more'); await wait(300); ok(!(await card(B).count()) && await add(B).count() === 1, '✕ stops an upload'); slow = 0; await wait(3200); ok(await B.evaluate(() => !window.TreeFlowApp.getState().tasks.find(t => t.id === 'Other').video), 'and it stays stopped');
  B.errs = B.errs.filter(e => !/403/.test(e)); // the delete that was refused, above
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
