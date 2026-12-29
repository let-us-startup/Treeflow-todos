// A big video is made smaller on the device before it is uploaded (public/shrink.js), after its sound was sent.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { ok, wait, until, local, twoPeople, shot, done, URL: HOME } = require('./helpers');
const MP4 = fs.readFileSync(path.resolve(__dirname, '../fixtures/clip.mp4'));
// The 12-second clip, made heavy with 13 MB that players skip (an MP4 "free" box)
const heavy = (mb) => { const h = Buffer.alloc(8), size = Math.round(mb * 1048576); h.writeUInt32BE(size, 0); h.write('free', 4, 'latin1'); return Buffer.concat([MP4, h, Buffer.alloc(size - 8)]); };
(async () => {
  const V = await require('./video-server')(), { store, ctl, serve, log } = V;
  const browser = await chromium.launch(); let { A, B } = await twoPeople(browser);
  await local(A, `['One', 'Two', 'Three', 'Four', 'Five'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 5));
  const ctx = A.context(); await ctx.route('**/api/video**', serve); await A.reload(); const ready = (p) => until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await ready(A);
  // shrink.js can be held back, or made to fail
  let mode = 'real', asked = 0; await ctx.route('**/shrink.js', async r => { asked++; if (mode === 'real') return r.continue(); if (mode === 'fail') return r.fulfill({ contentType: 'text/javascript', body: 'self.onmessage = () => self.postMessage({ why: "no" })' }); return r.fulfill({ contentType: 'text/javascript', body: 'self.onmessage = () => self.postMessage({ pct: 40 })' }); });
  const go = async (p, id) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(200); }, ctext = async (p) => (await p.locator('.video-card').count()) ? (await p.innerText('.video-card')).replace(/\s+/g, ' ').trim() : '';
  const pick = async (task, buffer) => { await go(A, task); await until(() => A.locator('.focused-root-chips [data-quick="attach"]').count()); const f = path.join(require('os').tmpdir(), `tf-${process.pid}.mp4`); fs.writeFileSync(f, buffer); const c = A.waitForEvent('filechooser'); await A.locator('.focused-root-chips [data-quick="attach"]').tap(); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(f); return f; };
  const vid = (p, id) => p.evaluate((id) => (window.TreeFlowApp.getState().tasks.find(t => t.id === id) || {}).video || null, id), kept = (v) => v && store.get('main/' + v.id), up = (id) => until(async () => { const v = await vid(A, id); return v && !v.up && kept(v) ? v : null; }, 20000);
  // ---- a small one stays as it is
  await pick('One', MP4); let v = await up('One'); ok(kept(v).buf.equals(MP4) && !asked, 'a normal recording is not touched');
  // ---- a big one: the sound first, then smaller, then up
  mode = 'hold'; const n0 = log.length; await pick('Two', heavy(13)); ok(await until(async () => /Making it smaller 40%/.test(await ctext(A)), 9000), 'says so: ' + await ctext(A)); await shot(A, 'shrink-1'); ok(await until(async () => /steps found/.test(await ctext(A)), 9000), 'the steps are there meanwhile: ' + await ctext(A)); ok(!log.slice(n0).some(x => /part\//.test(x)), 'nothing big was sent');
  // closed while it works, then opened again
  const errs = A.errs; await A.close(); mode = 'real'; A = await ctx.newPage(); A.errs = errs; A.on('pageerror', e => errs.push(e.message)); await A.goto(HOME); await ready(A); v = await up('Two');
  ok(v && kept(v).buf.length < 1048576 && v.size === kept(v).buf.length && kept(v).httpMetadata.contentType === 'video/mp4', `closed and opened again: made smaller and uploaded (13 MB → ${v && Math.round(kept(v).buf.length / 1024)} KB)`); ok(log.slice(n0).filter(x => /PUT.*part\//.test(x)).length === 1, 'only the small one was sent');
  const info = await A.evaluate((b) => new Promise(r => { const e = document.createElement('video'); e.onloadedmetadata = () => r([Math.round(e.duration), e.videoWidth > 0]); e.onerror = () => r('error'); e.src = 'data:video/mp4;base64,' + b; }), kept(v).buf.toString('base64')); ok(info[0] === 12 && info[1], 'it plays, all 12 seconds'); ok(kept(v).buf.includes('mp4a') || kept(v).buf.includes('Opus'), 'with its sound');
  // ---- can't be made smaller: uploaded as it is
  mode = 'fail'; const big = heavy(13.5); await pick('Three', big); v = await up('Three'); ok(v && kept(v).buf.equals(big), 'can’t be made smaller: the video itself is uploaded');
  // ---- stopped while it works; another video doesn't wait for it
  mode = 'hold'; await pick('Four', heavy(13)); await until(async () => /smaller 40%/.test(await ctext(A)), 9000); await pick('Five', MP4); v = await up('Five'); ok(v && kept(v).buf.equals(MP4), 'a small one passes it'); const four = await vid(A, 'Four'); await go(A, 'Four'); await A.tap('.video-more'); await wait(250); await A.locator('#pick-backdrop .pick-item').filter({ hasText: /Stop/ }).tap(); ok(await until(async () => !(await vid(A, 'Four'))) && !kept(four), 'stopped'); ok(await until(async () => !(await A.locator('#video-dock').count()) || /to review(?![\s\S]*⬆)/.test(await A.innerText('#video-dock'))), 'nothing left uploading');
  B.errs = B.errs.filter(e => !/404/.test(e)); A.errs = A.errs.filter(e => !/404|410/.test(e)); fs.rmSync(path.join(require('os').tmpdir(), `tf-${process.pid}.mp4`), { force: true }); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
