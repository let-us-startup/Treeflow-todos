// Uploading a video keeps going: several at once, no internet, closing the app, a deleted task, stopping.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { ok, wait, until, local, twoPeople, shot, done, URL: HOME } = require('./helpers');
const CLIP = path.resolve(__dirname, '../fixtures/clip.webm'), MP4 = CLIP.replace('webm', 'mp4');
(async () => {
  const V = await require('./video-server')(), { store, ups, ai, ctl, serve, log } = V; ctl.piece = 9000;
  const browser = await chromium.launch(); let { A, B } = await twoPeople(browser);
  await local(A, `['One', 'Two', 'Three'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  const ctx = A.context(); await ctx.route('**/api/video**', serve); await A.reload(); const ready = (p) => until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await ready(A);
  const go = async (p, id) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(200); };
  const dock = async (p) => (await p.locator('#video-dock').count()) ? (await p.innerText('#video-dock')).replace(/\s+/g, ' ').trim() : '', ctext = async (p) => (await p.locator('.video-card').count()) ? (await p.innerText('.video-card')).replace(/\s+/g, ' ').trim() : '';
  const pick = async (p, task, file) => { await go(p, task); await until(() => p.locator('.focused-root-chips [data-quick="attach"]').count()); const c = p.waitForEvent('filechooser'); await p.locator('.focused-root-chips [data-quick="attach"]').tap(); await p.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(file); };
  const vidOf = (p, id) => p.evaluate((id) => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === id); return t && t.video || null; }, id), whole = (id, f) => store.has('main/' + id) && store.get('main/' + id).buf.equals(fs.readFileSync(f));
  // ---- two at once, while doing something else
  ctl.slow = 1200; await pick(A, 'One', MP4); await pick(A, 'Two', CLIP); ok(await until(async () => /Waiting · 2nd in line/.test(await ctext(A))), 'the second waits: ' + await ctext(A)); await go(A, null);
  ok(await until(async () => /2 tasks to review (One|Two) and 1 more · ⬆ \d+% ›/.test(await dock(A))), 'the steps of both come while the first uploads: ' + await dock(A)); await shot(A, 'dock-2');
  ok(await A.evaluate(() => { const a = document.getElementById('video-dock').getBoundingClientRect(), b = document.querySelector('.fab-add').getBoundingClientRect(); return a.bottom < b.top && a.left >= 0 && a.right <= innerWidth; }), 'the bar is above Add Task');
  for (let i = 0; i < 2; i++) { await until(async () => /to review/.test(await dock(A))); await A.tap('#video-dock'); await wait(250); await A.locator('#pick-backdrop.open .pick-item').first().tap(); await until(() => A.isVisible('#steps-backdrop.open')); await A.tap('#steps-backdrop .steps-yes'); await wait(150); }
  ok(await until(async () => /^⬆ 2 videos · \d+%/.test(await dock(A))), 'then what is uploading: ' + await dock(A)); await shot(A, 'dock-1'); await A.tap('#video-dock'); await wait(250); ok(/One.*Uploading \d+%.*Two.*Waiting/s.test(await A.innerText('#pick-backdrop')), 'the list'); await shot(A, 'dock-3'); await A.tap('#pick-backdrop [aria-label="Close"]');
  // ---- no internet
  await go(A, 'One'); ctl.down = true; await ctx.setOffline(true); ok(await until(async () => /No internet · continues by itself/.test(await ctext(A)) && /No internet/.test(await dock(A))), await ctext(A)); await shot(A, 'dock-4'); await wait(1500);
  const before = log.filter(x => /part/.test(x)).length; ctl.down = false; await ctx.setOffline(false); ok(await until(() => log.filter(x => /part/.test(x)).length > before, 6000), 'goes on when it is back');
  // ---- closed in the middle, and opened again
  const one = (await vidOf(A, 'One')).id, sent = await until(() => A.evaluate(() => new Promise(r => { const q = indexedDB.open('treeflow_videos', 1); q.onsuccess = () => { const g = q.result.transaction('jobs').objectStore('jobs').get('One'); g.onsuccess = () => r(g.result && g.result.parts.length >= 2 ? g.result.parts.length : 0); }; })), 9000);
  const errs = A.errs; await A.close(); await wait(1500); const upTo = log.length; ok(sent >= 2 && !store.has('main/' + one), `closed after ${sent} pieces`); ctl.slow = 100;
  A = await ctx.newPage(); A.errs = errs; A.on('pageerror', e => errs.push(e.message)); await A.goto(HOME); await ready(A); ok(await until(() => whole(one, MP4), 15000), 'opened again: finished'); ok(!log.slice(upTo).some(x => x.includes(`${one}/part/1/`)), 'from where it was, not from the start');
  ok(await until(async () => { const v = await vidOf(A, 'Two'); return v && whole(v.id, CLIP) && !v.up; }, 15000), 'and the second one'); ok(await until(async () => await dock(A) === ''), 'nothing left to show'); ok(await until(async () => !(await vidOf(B, 'One')).up && !(await vidOf(B, 'Two')).up), 'the others can play both');
  ok(await until(() => A.evaluate(() => new Promise(r => { const q = indexedDB.open('treeflow_videos', 1); q.onsuccess = () => { const g = q.result.transaction('files').objectStore('files').count(); g.onsuccess = () => r(g.result === 0); }; }))), 'the copies are gone from this device');
  // ---- the server forgot a half upload (7 days)
  ctl.slow = 700; await pick(A, 'Three', MP4); await until(() => log.filter(x => /part\/2/.test(x)).length > 2 && ups.size); ups.clear(); ctl.slow = 50; const three = (await vidOf(A, 'Three')).id; ok(await until(() => whole(three, MP4), 15000) && log.some(x => /restart/.test(x)), 'starts again by itself'); await until(async () => !(await vidOf(A, 'Three')).up);
  // ---- replacing: ✕ brings the old one back
  ctl.slow = 1500; await A.tap('.video-more'); await wait(200); const c = A.waitForEvent('filechooser'); await A.locator('#pick-backdrop .pick-item').filter({ hasText: 'Replace' }).tap(); await (await c).setFiles(CLIP); await until(async () => (await vidOf(A, 'Three')).id !== three); await A.tap('#video-dock'); await wait(250); await A.tap('#pick-backdrop [aria-label="Stop this upload"]'); ok(await until(async () => (await vidOf(A, 'Three')).id === three) && whole(three, MP4) && await dock(A) === '', 'stopped: the old video is back'); await wait(1800); ok([...store.keys()].filter(k => /^main\/(?!cost-)/.test(k)).length === 6, 'nothing left behind ' + [...store.keys()].length);
  // ---- its task is deleted while it uploads (Undo has passed: a minute later)
  await local(A, `st.tasks.find(t => t.id === 'Three').video = null;`); ctl.slow = 2500; await pick(A, 'Three', MP4); await until(async () => await vidOf(A, 'Three')); await go(A, null);
  await A.evaluate(() => { const real = Date.now; window.__later = () => { Date.now = () => real() + 70000; }; }); await local(A, `st.tasks = st.tasks.filter(t => t.id !== 'Three');`); await wait(500); ok(/1 video/.test(await dock(A)), 'still going: Undo is possible'); await A.evaluate(() => { window.__later(); window.TreeFlowApp.render(); }); ok(await until(async () => await dock(A) === ''), 'then it stops');
  B.errs = B.errs.filter(e => !/404/.test(e)); A.errs = A.errs.filter(e => !/404|410/.test(e)); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
