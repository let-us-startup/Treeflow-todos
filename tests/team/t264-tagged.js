// Someone tagged you in a comment: @ on Activity in place of the dot. A tap opens the comments, those first.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  await local(A, `const n = Date.now(), T = (id, who) => ({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, assigneeUids: who ? [who] : [], assigneeUid: who }); st.tasks.push(T('Pay', a), T('Home', null), T('Bank', a));`, b); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  const say = (id, t) => A.evaluate(([i, t]) => window.TreeFlowApp.team.sendMessage(i, t), [id, t]), mark = () => B.$eval('#mode-recent', e => (e.classList.contains('news') ? getComputedStyle(e, '::after').content : '')), rows = () => B.$$eval('.cm-row.new', l => l.map(r => r.querySelector('.cm-title').textContent + (r.classList.contains('tagged') ? ' @' : ''))), chip = () => B.$eval('.act-types .active', e => e.dataset.actType);
  await say('Pay', 'A comment for whoever has it'); ok(await until(async () => await mark() === '""'), 'not tagged: a dot'); await B.tap('#mode-recent'); ok(await chip() === 'recents', 'and Activity opens as always'); await B.tap('#mode-plan');
  await say('Home', '@Dev can you look at this?'); ok(await until(async () => await mark() === '"@"') && await A.$eval('#mode-recent', e => !e.classList.contains('tagged')), 'tagged: @, only for the one who is tagged'); await say('Bank', 'Something newer'); await until(async () => (await B.evaluate(() => window.TreeFlowApp.team.unread(window.TreeFlowApp.getState().tasks.find(t => t.id === 'Bank'))))); await shot(B, 't264-icon');
  await B.tap('#mode-recent'); ok(await chip() === 'comment' && (await rows()).join() === 'Home @,Bank,Pay', 'a tap: the comments, yours first: ' + (await rows()).join()); await shot(B, 't264-list');
  await B.tap('[data-act-type="recents"]'); await B.tap('#mode-recent'); ok(await until(async () => await chip() === 'comment'), 'also from inside Activity');
  await B.setViewportSize({ width: 360, height: 640 }); await shot(B, 't264-small'); ok(await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out'); await B.setViewportSize({ width: 1200, height: 800 }); await shot(B, 't264-wide'); await B.setViewportSize({ width: 390, height: 664 });
  await B.tap('.cm-row.tagged'); await until(async () => await B.isVisible('#comments-page.open')); await wait(400); await B.click('#comments-page .cp-head .btn'); ok(await until(async () => await mark() === '""') && (await rows()).join() === 'Bank,Pay', 'read: the dot again, for the rest');
  await B.tap('#mode-plan'); await B.tap('#mode-recent'); ok(await chip() === 'recents', 'and Activity opens as always');
  // the tip
  await B.evaluate(async () => { localStorage.setItem('treeflow_tips_test', '1'); }); await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000);
  await B.evaluate(async () => { const T = window.__tfTeam, now = Date.now(), v = { first: '2026-12-28', reset: now, shown: {}, done: Object.fromEntries(['mic', 'record', 'next', 'bar', 'prompt', 'hide', 'moveto', 'clear', 'status', 'lock', 'swipe', 'total', 'listmore', 'boxmore', 'made', 'link', 'thumb', 'ask'].map(i => [i, now + 1])) }; await T.fb.setDoc(T.fb.doc(T.db, 'users', T.user.uid, 'prefs', 'tips'), v); });
  await B.tap('#mode-execute'); await say('Home', '@Dev once more'); ok(await B.waitForSelector('.first-tip:not([hidden])', { timeout: 8000 }).then(() => B.innerText('.first-tip')).then(t => /Someone tagged you/.test(t), () => false), 'the tip'); await shot(B, 't264-tip');
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
