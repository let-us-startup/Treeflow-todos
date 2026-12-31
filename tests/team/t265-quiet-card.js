// Once a task is written, its recording's card says nothing about the AI: no progress while it opens, no "AI stopped", no "steps added".
const { chromium } = require('playwright');
const path = require('path');
const { own, ok, wait, until, twoPeople, shot, done } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const { ai, serve, S: Step } = await require('./video-server')();
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser);
  let slow = 0; const posts = [];
  for (const p of [A, B]) { await p.context().route(/\/api\/(video|file)/, async (r) => { const q = r.request(); if (/\/steps$/.test(q.url())) { if (q.method() === 'POST') posts.push(q.url()); if (slow && p === B && q.method() === 'GET') await wait(slow); } return serve(r); }); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  await wait(500);
  const CARD = '#sheet-files .video-card', ON = '.focused-root-card .video-card', AI = /AI|✨|✓|⚠|[Ss]teps?\b|Listening|Generate|again/;
  const txt = async (sel, p = A) => (await p.locator(sel).count()) ? (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '';
  const quiet = async (p) => { const t = await txt(ON, p); return /Recording · 0:12/.test(t) && !AI.test(t) && !(await p.locator(ON + ' .video-bar').count()); };
  const task = (p, t) => p.evaluate((t) => { const x = window.TreeFlowApp.getState().tasks.find(y => y.title === t); return x ? { id: x.id, desc: x.description || '', video: x.video } : null; }, t);
  const focus = (p, id) => p.evaluate((id) => { window.TreeFlowApp.getState().focusedTaskId = id; window.TreeFlowApp.render(); }, id);
  const add = async (title, desc) => { await focus(A, null); await A.evaluate(() => document.querySelector('.fab-add').click()); await wait(350); await A.fill('#task-title-input', title); if (desc) await A.fill('#task-desc-input', desc); await until(() => A.locator('#sheet-attach-chip').count()); const c = A.waitForEvent('filechooser'); await A.tap('#sheet-attach-chip'); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(own(MP4)); await until(() => A.locator(CARD).count()); };
  const up = (t) => until(async () => { const x = await task(B, t); return x && x.video && !x.video.up; }, 15000);
  ai.title = 'x'; ai.brief = { background: '', todo: ['Add a pause button.'], keep: [], ask: [] }; ai.answer = [Step('Add a pause button', '00:02'), Step('Show the time left', '00:05')];

  // ---- stopped, but the task has its text
  await add('Written', 'Everything is here'); await until(() => A.locator(CARD + ' .ai-stop').count()); await A.tap(CARD + ' .ai-stop'); await until(async () => /AI stopped/.test(await txt(CARD))); await A.tap('#btn-save-task'); ok(await up('Written'), 'created'); await wait(1200);
  let t = await task(A, 'Written'); await focus(A, t.id); ok(await until(() => quiet(A)), 'stopped, and written: ' + await txt(ON)); await shot(A, 'quiet-1');
  // a teammate opens it, and the server is slow to answer: nothing claims to be writing
  slow = 2500; await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await until(() => task(B, 'Written')); await focus(B, t.id); await wait(300); ok(await quiet(B), 'while it opens: ' + await txt(ON, B)); await wait(4000); ok(await quiet(B), 'and after: ' + await txt(ON, B)); slow = 0;
  ok(!posts.length, 'opening it never starts the AI: ' + posts.length);
  // ⋯ still writes the steps again, and that is shown
  let go; ai.hold = new Promise(r => { go = r; }); await A.tap(ON + ' .video-more'); await wait(300); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Write the steps again' }).tap(); ok(await until(async () => /Stop AI/.test(await txt(ON))), '⋯ starts it: ' + await txt(ON)); go(); ai.hold = null;
  ok(await until(async () => /2 steps found/.test(await txt(ON))), 'what waits for a review is shown: ' + await txt(ON));

  // ---- the steps were added
  await add('Added'); await until(async () => /2 steps found/.test(await txt(CARD))); await A.tap('#btn-save-task'); ok(await up('Added'), 'created'); t = await task(A, 'Added'); await focus(A, t.id); ok(typeof t.video.added === 'number' && await until(() => quiet(A)), 'added: ' + await txt(ON)); await shot(A, 'quiet-2');

  // ---- stopped with nothing written: Generate again stays in sight
  await add('Empty'); await until(() => A.locator(CARD + ' .ai-stop').count()); await A.tap(CARD + ' .ai-stop'); await A.tap('#btn-save-task'); await up('Empty'); t = await task(A, 'Empty'); await focus(A, t.id); ok(await until(async () => /AI stopped Generate again/.test(await txt(ON))), 'nothing written yet: ' + await txt(ON));
  A.errs = A.errs.filter(e => !/404|410|Failed to load|ERR_/.test(e)); B.errs = B.errs.filter(e => !/404|410|Failed to load|ERR_/.test(e)); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
