// Android: the phone uploads by itself (Background Fetch), so it finishes when TreeFlow is closed. Real service worker, real port.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const { ok: check, until, local, gateText, OWNER } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4'), PORT = 8767, HOME = `http://localhost:${PORT}/?emulator=1&owner=${OWNER}`;
const ok = (c, m) => { check(c, m); if (!c) process.exitCode = 1; };
(async () => {
  const { store, ctl, log, listen } = await require('./video-server')(); ctl.piece = 20000; await listen(PORT);
  const browser = await chromium.launch({ channel: 'chromium' }), ctx = await browser.newContext({ ...devices['Pixel 7'] }), errs = []; // the full browser: the small headless one has no background uploads
  await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.0\/(firebase-[a-z]+\.js)$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(process.env.FIREBASE_SDK_DIR, route.request().url().split('/').pop())) }));
  await ctx.addInitScript(() => { try { localStorage.setItem('treeflow_team_seen', String(Date.now())); sessionStorage.setItem('treeflow_keep_place', '1'); } catch (_) {} });
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(HOME); return p; }, ready = (p) => until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000);
  let A = await open(); await until(async () => /Sign in/.test(await gateText(A)), 15000); await A.evaluate((e) => window.__tfTestSignIn(e, 'Olivia Owner'), OWNER); await ready(A);
  await A.evaluate(() => navigator.serviceWorker.ready); await local(A, `['One', 'Two'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`);
  const vidOf = (p, id) => p.evaluate((id) => (window.TreeFlowApp.getState().tasks.find(t => t.id === id) || {}).video || null, id), whole = (id) => store.has('main/' + id) && store.get('main/' + id).buf.equals(fs.readFileSync(MP4));
  const pick = async (p, task) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, task); await until(() => p.locator('.focused-root-chips [data-quick="attach"]').count()); const c = p.waitForEvent('filechooser'); await p.locator('.focused-root-chips [data-quick="attach"]').tap(); await p.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(MP4); await until(async () => (await vidOf(p, task)) !== null); return (await vidOf(p, task)).id; };
  if (!Object.values(os.networkInterfaces()).flat().some(i => i && !i.internal)) console.log('NOTE no network here: the browser holds background uploads back');
  // ---- open: the phone does the pieces, the service worker the end
  const one = await pick(A, 'One'); ok(await until(() => whole(one), 20000), 'uploaded'); const mine = log.filter(x => x.includes(one)); ok(mine.filter(x => /part/.test(x)).length === 3 && mine.filter(x => /part/.test(x)).every(x => /ticket/.test(x)) && mine.some(x => /done ticket/.test(x)), 'by the phone, each piece once: ' + mine.filter(x => /part|done/.test(x)).length);
  ok(await until(async () => !(await vidOf(A, 'One')).up, 10000), 'and the task knows');
  // ---- closed right after picking
  ctl.slow = 1500; const two = await pick(A, 'Two'); await until(() => log.some(x => x.includes(`${two}/part/1`)), 10000); await A.close(); ok(!store.has('main/' + two), 'closed while it uploads'); ok(await until(() => whole(two), 25000), 'finished without TreeFlow open');
  A = await open(); await ready(A); ok(await until(async () => { const v = await vidOf(A, 'Two'); return v && !v.up; }, 10000), 'opened again: the task knows'); ok(log.filter(x => x.includes(two) && /part/.test(x)).length === 3, 'nothing is sent twice');
  await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); }); ok(await until(() => A.evaluate(() => /steps found/.test((document.getElementById("video-dock") || {}).innerText)), 8000), 'its steps are waiting: ' + await A.evaluate(() => (document.getElementById('video-dock') || {}).innerText));
  // ---- attachments: the same, also when closed right after picking
  await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = 'One'; window.TreeFlowApp.render(); }); ctl.slow = 2500; const c = A.waitForEvent('filechooser'); await A.locator('.focused-root-chips [data-quick="attach"]').tap(); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Photo or file' }).tap(); await (await c).setFiles([{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('aaa') }, { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('bbb') }]);
  const filesNow = (p) => p.evaluate(() => (window.TreeFlowApp.getState().tasks.find(t => t.id === 'One') || {}).files || []); await until(() => log.some(x => /PUT \/api\/file/.test(x)), 10000); await A.close(); const kept = () => [...store.keys()].filter(k => /file-/.test(k)).length; ok(kept() < 2, 'closed while the files upload'); ok(await until(() => kept() === 2, 20000), 'both arrive without TreeFlow open'); await new Promise(r => setTimeout(r, 1000));
  A = await open(); await ready(A); ok(await until(async () => { const f = await filesNow(A); return f.length === 2 && f.every(x => !x.up); }, 12000) && log.filter(x => /PUT \/api\/file/.test(x)).length === 2, 'opened again: the task knows, nothing sent twice');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs)); const bad = process.exitCode; console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad || 0);
})().catch(e => { console.error(e); process.exit(1); });
