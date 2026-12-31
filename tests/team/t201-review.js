// Tasks made from a recording stay on the list until Save is tapped in the Review box. Written again: add to my text, or replace it.
const { chromium } = require('playwright');
const path = require('path');
const { own, ok, wait, until, twoPeople, shot, done, URL: HOME } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const { w, ai, serve, S: Step } = await require('./video-server')();
  const brief = (t) => ({ todo: [t] }), briefText = (t) => w.briefOf(JSON.stringify({ brief: brief(t) }));
  const browser = await chromium.launch(); let { A, B } = await twoPeople(browser); const errs = A.errs, ctx = A.context();
  for (const P of [A, B]) { await P.context().route(/\/api\/(video|file)/, serve); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  const BOX = '#steps-backdrop.open ', gate = () => { let f; const p = new Promise(r => { f = r; }); p.free = f; return p; };
  const txt = async (sel, p = A) => (await p.locator(sel).count()) ? (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '', dock = () => txt('#video-dock');
  const task = (t, p = A) => p.evaluate((t) => { const s = window.TreeFlowApp.getState().tasks, x = s.find(y => y.title === t); return x ? { id: x.id, desc: x.description, video: x.video, kids: s.filter(y => y.parentId === x.id).sort((a, b) => a.createdAt - b.createdAt).map(y => y.title).join('|') } : null; }, t);
  const go = (t) => A.evaluate((t) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = t ? s.tasks.find(x => x.title === t).id : null; window.TreeFlowApp.render(); }, t);
  // Created while the AI is still writing
  const early = async (title, steps, goal) => {
    ai.title = title; ai.brief = brief(goal); ai.answer = steps; ai.hold = gate(); await go(null); await A.evaluate(() => document.querySelector('.fab-add').click()); await wait(350);
    await A.evaluate(() => { document.getElementById('loc-trigger').click(); }); await wait(150); await A.evaluate(() => { const o = [...document.querySelectorAll('#loc-dropdown .loc-opt-name')].find(x => /Top level/.test(x.textContent)); if (o) o.click(); }); await wait(100); await until(() => A.locator('#sheet-attach-chip').count()); const c = A.waitForEvent('filechooser'); await A.tap('#sheet-attach-chip'); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(own(MP4));
    await until(async () => /Listening/.test(await txt('#sheet-files .video-card'))); await A.tap('#btn-save-task'); await wait(300); ai.hold.free(); ai.hold = null; ok(await until(() => task(title), 9000), 'created before the AI was finished: ' + title);
  };
  // (new tasks go to the top level, not into the last one)
  const S3 = [Step('Repair the Pay button', '00:02'), Step('Show an error when a card fails', '00:05'), Step('Test with an old phone', '00:08')];
  await early('Fix the payment page', S3, 'People can pay.');
  ok(await until(async () => await dock() === '✨ 1 task to review Fix the payment page ›' || /1 task to review Fix the payment page · ⬆/.test(await dock())), 'one: ' + await dock()); await wait(300); await shot(A, 't201-bar');
  ok(/✨ To review/.test(await txt('.task-row:has-text("Fix the payment page")')), 'marked on its row');
  // Looking is not enough
  await A.tap('#video-dock'); await wait(300); ok(await txt(BOX + '.modal-title') === 'Review' && await A.inputValue(BOX + '.review-title') === 'Fix the payment page' && /People can pay/.test(await A.inputValue(BOX + '.review-desc')) && await A.locator(BOX + '.video-step').count() === 3 && await txt(BOX + '.steps-yes') === 'Save with 3 subtasks', 'one waiting: the box, with title, description and steps'); await shot(A, 't201-box');
  await A.tap(BOX + '[aria-label="Close"]'); await wait(200); ok(/1 task to review/.test(await dock()), 'closed: it stays');
  await go('Fix the payment page'); await wait(300); ok(/1 task to review/.test(await dock()), 'opened: it stays'); await go(null);
  // More than one
  await early('New login screen', [Step('Make the fields bigger', '00:02'), Step('Remember the email', '00:05')], 'Faster login.'); await early('Timer sound', [Step('Timer sound', '00:02')], 'Hear the end.');
  ok(await until(async () => /3 tasks to review ?Fix the payment page and 2 more/.test(await dock())), 'three, also one with a single step: ' + await dock());
  await until(async () => !/⬆/.test(await dock()), 15000); ok(await until(async () => { const x = await task('Timer sound', B); return x && x.video.added === 0; }), 'the teammate has the title too'); await wait(500); await A.close(); A = await ctx.newPage(); A.errs = errs; A.on('pageerror', e => errs.push(e.message)); await A.goto(HOME); ok(await until(async () => /3 tasks to review/.test(await dock()), 20000), 'the app was closed: they stay: ' + await dock());
  await A.tap('#video-dock'); await wait(300); const list = await txt('#pick-backdrop.open'); ok(/^To review ✕ Fix the payment page 3 steps · from your recording › New login screen 2 steps · from your recording › Timer sound 1 step · from your recording ›$/.test(list), list); await shot(A, 't201-list');
  // Save: with changes, without subtasks, and the one whose step is the title
  await A.locator('#pick-backdrop.open .pick-item').first().tap(); await wait(300); await A.fill(BOX + '.review-title', 'Fix paying'); await A.fill(BOX + '.review-desc', 'My words'); await A.locator(BOX + '.video-tick').nth(1).tap(); ok(await txt(BOX + '.steps-yes') === 'Save with 2 subtasks', 'untick one'); await A.tap(BOX + '.steps-yes');
  let t = await until(() => task('Fix paying', B)); ok(t && t.desc === 'My words' && t.kids === 'Repair the Pay button|Test with an old phone', 'saved, for everyone: ' + JSON.stringify(t && [t.desc, t.kids])); ok(/“Fix paying” saved/.test(await txt('#toast')) && await until(async () => /2 tasks to review New login screen and 1 more/.test(await dock())), 'one less: ' + await dock());
  await A.tap('#video-dock'); await wait(300); await A.locator('#pick-backdrop.open .pick-item').first().tap(); await wait(300); for (const i of [0, 1]) await A.locator(BOX + '.video-tick').nth(i).tap(); ok(await txt(BOX + '.steps-yes') === 'Save without subtasks', await txt(BOX + '.steps-yes')); await A.tap(BOX + '.steps-yes');
  await until(async () => /1 task to review/.test(await dock())); ok((await task('New login screen')).kids === '', 'without subtasks'); await go('New login screen'); ok(/Recording/.test(await txt('.focused-root-card .video-card')) && !/✓|✨|AI/.test(await txt('.focused-root-card .video-card')), await txt('.focused-root-card .video-card')); await go(null);
  await A.tap('#video-dock'); await wait(300); ok(!(await A.locator(BOX + '.video-step').count()) && await txt(BOX + '.steps-yes') === 'Save', 'its only step is the title: nothing to tick: ' + await txt(BOX) + JSON.stringify((await task('Timer sound')).video.added)); await A.tap(BOX + '.steps-yes'); ok(await until(async () => !(await dock())), 'all reviewed: the bar is gone');
  // ---- written again
  const again = async () => { await A.locator('.focused-root-card .video-more').tap(); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Write the steps again' }).tap(); return until(async () => /to review/.test(await dock()), 12000); };
  await go('Fix paying'); ai.title = 'Payments on Android'; ai.brief = brief('New text.'); ai.answer = [Step('Repair the Pay button', '00:02'), Step('Tell the customers', '00:09')]; ok(await again(), 'written again: to review ' + await dock()); t = await task('Fix paying'); ok(t && t.desc === 'My words', 'nothing changed yet');
  await A.tap('#video-dock'); await wait(300); const val = async () => [await A.inputValue(BOX + '.review-title'), await A.inputValue(BOX + '.review-desc')].join(' / '); ok(await val() === `Fix paying / My words\n\n${briefText('New text.')}` && await txt(BOX + '.steps-yes') === 'Save with 1 subtask', 'added below; what is a subtask already isn\'t ticked: ' + await val()); await shot(A, 't201-again');
  await A.locator(BOX + '.seg button').nth(1).tap(); ok(await val() === `Payments on Android / ${briefText('New text.')}`, 'Replace it: ' + await val()); await A.locator(BOX + '.seg button').nth(0).tap(); ok(/^Fix paying/.test(await val()), 'and back'); await A.locator(BOX + '.seg button').nth(1).tap(); await A.tap(BOX + '.steps-yes');
  t = await until(() => task('Payments on Android', B)); ok(t && t.desc === briefText('New text.') && t.kids === 'Repair the Pay button|Test with an old phone|Tell the customers' && !t.video.again, 'replaced; no subtask is deleted: ' + JSON.stringify(t && [t.desc, t.kids])); ok(await until(async () => !(await dock())), 'reviewed');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
