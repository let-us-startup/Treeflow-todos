// First-time tips in a team: the 🎤 and 🔒 tips, the ☆ only for who may set priorities, and seen on one phone is seen on all.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, person, twoPeople, done, URL, DEV } = require('./helpers');
(async () => {
  const { serve } = await require('./video-server')();
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), { A, B } = await twoPeople(browser);
  const ready = async (P) => { await P.context().route(/\/api\/(video|file|cost|voice)/, serve); await P.context().grantPermissions(['microphone']); await P.evaluate(() => localStorage.setItem('treeflow_tips_test', '1')); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await P.evaluate(() => document.getElementById('mode-plan').click()); };
  await local(A, `const n = Date.now(); for (const id of ['Pay', 'Other']) st.tasks.push({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n });`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  await Promise.all([ready(A), ready(B)]);
  const tip = (p, ms = 4000) => p.waitForSelector('.first-tip:not([hidden])', { timeout: ms }).then(() => p.innerText('.first-tip'), () => ''), close = (p) => p.evaluate(() => document.getElementById('task-sheet-backdrop').click());
  ok(/Put a task in Priority[^]*Your team sees Priority first[^]*Only you, the owner/.test(await tip(A)), 'the owner: ☆, with 🔒'); await shot(A, 't217-owner'); await A.tap('.first-tip-ok');
  ok(await tip(B, 2500) === '', 'a teammate gets nothing about ☆');
  // ---- 🎤
  await B.tap('#fab-add-task'); ok(/Say it instead of typing/.test(await tip(B)), 'Add Task: 🎤'); await shot(B, 't217-mic');
  await B.locator('#task-title-input').pressSequentially('x'); ok(!(await B.isVisible('.first-tip')), 'typing puts it aside'); await B.fill('#task-title-input', ''); await close(B); await wait(700);
  await B.tap('#fab-add-task'); ok(/Say it/.test(await tip(B)), 'the next time it is back'); await B.tap('#btn-voice'); ok(!(await B.isVisible('.first-tip')) && await until(() => B.isVisible('#voice-bar')), 'the 🎤 works at once and closes it');
  await B.tap('#voice-bar .v-cancel'); await close(B); await wait(700); await B.tap('#fab-add-task'); ok(await tip(B, 2500) === '', 'not again after using it'); await close(B); await wait(500);
  // ---- 🔒
  await B.evaluate(() => window.TreeFlowApp.team.openComments('Pay')); ok(/only you can see/.test(await tip(B)), 'comments: 🔒'); await shot(B, 't217-lock'); await wait(1500); ok(await B.isVisible('.first-tip'), 'it stays after it was saved'); await B.tap('.first-tip-ok');
  ok(await until(() => B.evaluate(() => { const k = Object.keys(localStorage).find(x => /^treeflow_tips_(?!test)/.test(x)), d = JSON.parse(localStorage.getItem(k)).done; return d.mic && d.lock; })), 'kept for this person');
  // ---- the same person on another phone
  await wait(800); const C = await person(browser, 'dev2'); await C.goto(URL); await until(() => C.evaluate(() => !!window.__tfTestSignIn)); await C.evaluate((e) => window.__tfTestSignIn(e, 'Dev Eloper'), DEV); await until(() => C.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await ready(C);
  await C.tap('#fab-add-task'); ok(await tip(C, 3000) === '', 'another phone: 🎤 was seen'); await close(C); await C.evaluate(() => window.TreeFlowApp.team.openComments('Pay')); ok(await tip(C, 2500) === '', 'and 🔒 too');
  await C.evaluate(() => document.querySelector('#comments-page .cp-head .btn').click()); await C.tap('#btn-more'); await C.tap('#btn-tips'); ok(await until(() => B.evaluate(() => /Tips: Off/.test(document.getElementById('btn-tips').textContent))), 'off on one phone is off on the other');
  await C.evaluate(() => document.getElementById('btn-tips').click()); await C.tap('#fab-add-task'); ok(/Say it/.test(await tip(C)), 'on again: shown again');
  ok(!C.errs.length, 'no errors ' + C.errs); await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
