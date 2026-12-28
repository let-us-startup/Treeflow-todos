// Team settings → Running cost: what the AI and the storage cost, for the owner only.
const { chromium } = require('playwright');
const path = require('path');
const { ok, wait, until, twoPeople, shot, done } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const { store, ctl, serve, w } = await require('./video-server')();
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser);
  for (const P of [A, B]) { await P.context().route(/\/api\/(video|file|cost)/, serve); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  await wait(500);
  const txt = async (sel) => (await A.locator(sel).count()) ? (await A.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '', BOX = '#cost-modal.open .tm-body';
  const settings = async () => { await A.click('#btn-more'); await A.click('#more-menu [data-team="settings"]'); }, shut = (id) => A.click(`#${id} [aria-label="Close"]`);
  // nothing yet
  await settings(); ok(await until(async () => await txt('.cost-line') === '💰 Running cost🔒 ₹0 this month ›'), await txt('.cost-line'));
  await A.click('.cost-line'); ok(/· ₹0 .*AI steps ₹0 No recordings Counted from 27 Dec .*Storage ₹0 0 MB of 10 GB free/.test(await txt(BOX)), await txt(BOX)); await shut('cost-modal'); ok(await A.isVisible('#team-settings-modal'), 'back in the settings'); await shut('team-settings-modal');
  // one recording, through the real server code: what Google says it used is counted, and stays when the recording is deleted
  await A.evaluate(() => document.querySelector('.fab-add').click()); await wait(350); await A.fill('#task-title-input', 'Timer'); const c = A.waitForEvent('filechooser'); await A.tap('#sheet-attach-chip'); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(MP4);
  ok(await until(async () => /steps found/.test(await txt('#sheet-files .video-card')), 9000), 'steps written'); await A.tap('#sheet-files .video-x'); await until(() => ![...store.keys()].some(k => k.endsWith('.json'))); await A.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(300);
  const notes = [...store].filter(([k]) => /^main\/cost-\d{4}-\d\d-/.test(k)); ok(notes.length === 1 && notes[0][1].customMetadata.in === '4000' && notes[0][1].customMetadata.audio === '3500' && notes[0][1].customMetadata.out === '400' && notes[0][1].buf.length === 0, 'counted once: ' + JSON.stringify(notes.map(n => n[1].customMetadata)));
  await settings(); ok(await until(async () => await txt('.cost-line') === '💰 Running cost🔒 About ₹0.21 this month ›'), await txt('.cost-line')); await shut('team-settings-modal');
  ok(Math.abs(w.dollars('gemini-2.5-flash-lite', 1e6, 5e5, 1e6) - 0.6) < 1e-9 && w.dollars('something-new', 1e6, 0, 0) === 0.3, 'prices of other models');
  // a lot, and earlier months (as if it had been running since October)
  const now = new Date(), put = (k, size, at, meta) => store.set('main/' + k, { buf: Buffer.alloc(0), size, at, customMetadata: meta }), m = now.toISOString().slice(0, 7);
  put('a'.repeat(32), 11.6e9, now); put('b'.repeat(32) + '.json', 2e3, now); put('file-' + 'c'.repeat(32), 0.4e9, now);
  for (let i = 0; i < 19; i++) put(`cost-${m}-x${i}`, 0, now, { id: 'r' + (i % 13), model: 'gemini-3.5-flash-lite', in: '100000', audio: '90000', out: '10000' });
  await settings(); ok(await until(async () => /About ₹102 this month/.test(await txt('.cost-line')), 5000), await txt('.cost-line')); await A.locator('.cost-line').scrollIntoViewIfNeeded(); await shot(A, 'cost-1'); await A.click('.cost-line'); await wait(200); const t = await txt(BOX);
  ok(/about ₹102 .*AI steps ₹99 14 recordings · about ₹7.1 each .*Storage ₹2.9 12 GB · the first 10 GB are free Recordings 11.6 GB · Files 400 MB/.test(t), t); await shot(A, 'cost-2');
  ok(await A.locator('.cost-bill').evaluateAll(l => l.map(x => x.host + x.target).join()) === 'aistudio.google.com_blank,dash.cloudflare.com_blank,dash.cloudflare.com_blank,console.firebase.google.com_blank,vimeo.com_blank', 'links to the bills'); ok(await A.evaluate(() => { const m = document.querySelector('#cost-modal .modal'); return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), 'fits the phone');
  // months
  await shut('cost-modal'); await A.evaluate(() => { const T = window.__tfTeam, d = T.cost.data, x = d.months[d.months.length - 1]; d.months = [{ ...x, m: '2025-11', ai: 4, recordings: 1, storage: 0 }, x]; }); await A.click('.cost-line'); ok(await A.isDisabled('[data-go="1"]'), 'this month is the last'); await A.click('[data-go="-1"]'); ok(/^November 2025 · about ₹4 .*1 recording .*without what was deleted since/.test(await txt(BOX)) && await A.isDisabled('[data-go="-1"]'), await txt(BOX)); await A.click('[data-go="1"]'); ok(/about ₹102/.test(await txt(BOX)), 'and back'); 
  await A.keyboard.press('Escape'); await wait(200); if (await A.locator('#cost-modal.open').count()) await shut('cost-modal'); if (await A.locator('#team-settings-modal.open').count()) await shut('team-settings-modal');
  // no internet
  await A.evaluate(() => { window.__tfTeam.cost = null; }); ctl.down = true; await settings(); await A.click('.cost-line'); ok(await until(async () => /Couldn't load it. Check your internet. Try again/.test(await txt(BOX))), await txt(BOX)); ctl.down = false; await A.click('.cost-again'); ok(await until(async () => /about ₹102/.test(await txt(BOX))), 'tried again');
  // the others: not in the app, and not from the server
  await B.click('#btn-more'); await wait(200); ok(!(await B.locator('#more-menu [data-team="settings"]:visible').count()), 'no settings for a member'); const r = await B.evaluate(async () => { const f = await fetch('/api/cost', { headers: { Authorization: 'Bearer ' + await window.__tfTeam.user.getIdToken() } }); return f.status + JSON.stringify(await f.json()); }); ok(r === '403{"why":"owner"}', 'the server says no: ' + r); ok(await B.evaluate(async () => (await fetch('/api/cost')).status) === 403, 'nor without a sign-in');
  A.errs = A.errs.filter(e => !/Failed to load|ERR_/.test(e)); B.errs = B.errs.filter(e => !/403/.test(e)); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
