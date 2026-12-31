// Who sees the Goals box: the owner chooses in its ⋯ menu, for the whole team or only for themselves (then with 🔒).
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser);
  await local(A, `[['big', true], ['milk', false]].forEach(([id, isGoal], i) => st.tasks.push({ id, title: id, isGoal, parentId: null, completed: false, tagIds: [], createdAt: Date.now() + i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  for (const p of [A, B]) { await p.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await p.click('#mode-execute'); await wait(250); }
  const G = '.extra-group[data-group-id="goals"]', head = (p) => p.innerText(G + ' .group-header').catch(() => ''), menu = async (p) => { await p.locator(G + ' .group-menu-btn').tap(); await wait(200); return p.innerText('#pick-backdrop'); };
  const choose = async (id) => { await A.tap('#goals-for'); await wait(200); await shot(A, 't259-choose'); await A.tap(id); };
  const close = (p) => p.tap('#pick-backdrop [aria-label="Close"]');
  ok(/Goals/.test(await head(A)) && !/🔒/.test(await head(A)) && /Goals/.test(await head(B)), 'at first everyone sees it, without 🔒');
  ok(!/Who sees/.test(await menu(B)), 'a teammate has no such choice'); await close(B);
  ok(/Who sees this box\s*Everyone in the team/.test(await menu(A)), 'the owner has it in ⋯'); await shot(A, 't259-menu');
  await choose('#goals-for-me');
  ok(await until(async () => /🔒/.test(await head(A))), 'only me: 🔒 on Goals'); await shot(A, 't259-only-me');
  ok(await until(async () => !await B.$(G)) && /milk/.test(await B.innerText('#task-output')) && /big/.test(await B.innerText('#task-output')), 'gone for the teammate, the tasks stay'); await shot(B, 't259-member');
  await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready).catch(() => false), 15000); await B.click('#mode-execute'); await wait(500); ok(!await B.$(G), 'also after a reload');
  await A.locator('#toast button').tap(); ok(await until(async () => !/🔒/.test(await head(A)) && !!await B.$(G)), 'Undo: everyone sees it again');
  await menu(A); await choose('#goals-for-me'); await until(async () => /🔒/.test(await head(A)));
  const t = await menu(A); ok(/Only me 🔒/.test(t) && !/Copy link/.test(t), 'the menu says so, and has no link for the team'); await close(A);
  await A.locator(G + ' .only-me').tap(); await wait(200); ok(/Your team doesn't see “Goals”/.test(await A.innerText('#only-me-backdrop')) && await A.isVisible('.only-me-share'), 'a tap on 🔒 explains it'); await A.tap('#only-me-backdrop [aria-label="Close"]');
  await local(A, `st.tasks.find(t => t.id === 'big').isGoal = false;`); await wait(300);
  ok(/🔒/.test(await head(A)), 'no goals left: the reminder has 🔒 too'); const n = await menu(A); ok(/Who sees this box/.test(n) && !/Sort/.test(n), 'and the choice'); await shot(A, 't259-none');
  await choose('#goals-for-all'); ok(await until(async () => !!await B.$(G) && !/🔒/.test(await head(A))), 'everyone again: no 🔒');
  ok(!await B.$(G + ' .group-menu-btn'), 'no goals: no ⋯ for a teammate');
  // The tip, only for the owner
  const tip = (p) => p.evaluate(async () => { const T = window.__tfTeam, ids = ['mic','record','next','bar','prompt','clear', 'status','hide','moveto','lock','thumb','link','total','listmore', 'boxmore','star','swipe','view','made'], v = { first: '2020-01-01', shown: {}, done: Object.fromEntries(ids.map(i => [i, 9])) };
    await T.fb.setDoc(T.fb.doc(T.db, 'users', T.user.uid, 'prefs', 'tips'), v); await new Promise(r => setTimeout(r, 300)); localStorage.setItem('treeflow_tips_test', '1'); localStorage.setItem('treeflow_tips_' + T.user.uid, JSON.stringify(v)); location.reload(); }).catch(() => {}).then(() => wait(500)).then(() => until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready).catch(() => false), 15000)).then(() => p.tap('#mode-execute')).then(() => p.waitForSelector('.first-tip:not([hidden])', { timeout: 4000 })).then(() => p.innerText('.first-tip'), () => '');
  ok(/Choose who sees Goals/.test(await tip(A)), 'the tip'); await shot(A, 't259-tip'); ok(!await tip(B), 'not for a teammate');
  await A.setViewportSize({ width: 1280, height: 800 }); await A.tap('.first-tip-ok'); await menu(A); await choose('#goals-for-me'); await until(async () => /🔒/.test(await head(A))); await shot(A, 't259-wide');
  await done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
