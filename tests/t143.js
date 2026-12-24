// Going back to a task shows it as you left it: view, filters, open groups, scroll. Opening a task starts on Tree.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState();
    const T = (id, title, parentId, due) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, estimateMin: 30, dueDate: due === undefined ? '' : iso(due) });
    s.tasks = [T('a', 'App dev', null, 0), T('l', 'Login page', 'a', 0), T('l1', 'Button', 'l', 0), T('l2', 'Password', 'l1', 1), T('o', 'Other', null, 0)];
    for (let i = 0; i < 25; i++) s.tasks.push(T('x' + i, 'Work ' + i, 'a', i % 2 ? 1 : 0));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  const chip = async (n) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150); await p.tap(`#views-bar .view-chip:has-text("${n}")`); await p.waitForTimeout(250); };
  const on = () => p.$eval('#views-bar .view-chip.active', e => e.textContent.trim());
  const S = () => p.evaluate(() => { const s = window.TreeFlowApp.getState(); return { f: s.focusedTaskId, sort: s.sortBy, g: JSON.stringify(s.collapsedGroupKeys), snaps: Object.keys(s.levelSnaps || {}).join() }; });
  const open = async (t) => { await p.locator('#task-output .task-title-btn:visible', { hasText: new RegExp(`^${t}$`) }).first().tap(); await p.waitForTimeout(300); };
  const back = async () => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150); await p.tap('#btn-focus-back'); await p.waitForTimeout(300); };
  await chip('Timeline'); await open('App dev'); ok(await on() === 'Tree', 'opening a task: Tree');
  await chip('Deadlines');
  await p.evaluate(() => { window.TreeFlowApp.getState().sortBy = 'title'; window.TreeFlowApp.render(); }); // an unsaved change
  const heads = await p.$$('#task-output .group-header'); ok(heads.length >= 2, 'groups: ' + heads.length);
  await heads[heads.length - 1].tap(); await p.waitForTimeout(200);
  const left = await S();
  const y = await p.evaluate(() => { document.querySelector('#task-output .task-title-btn'); window.scrollTo(0, 260); return window.scrollY; }); await p.waitForTimeout(200);
  await p.evaluate(() => [...document.querySelectorAll('#task-output .task-title-btn')].find(e => e.textContent.trim() === 'Login page' && e.offsetParent).click()); await p.waitForTimeout(300);
  ok((await S()).f === 'l' && await on() === 'Tree', 'deeper: Tree again');
  await chip('By Time'); await open('Button'); ok(await on() === 'Tree', 'a third level: Tree');
  await p.evaluate(() => document.getElementById('btn-focus-back').click()); await p.waitForTimeout(300);
  ok((await S()).f === 'l' && await on() === 'By Time', 'back: By Time, as left: ' + await on());
  await p.evaluate(() => document.getElementById('btn-focus-back').click()); await p.waitForTimeout(300);
  const now = await S();
  ok(now.f === 'a' && await on() === 'Deadlines', 'back again: Deadlines: ' + await on());
  ok(now.sort === 'title' && now.g === left.g, 'unsaved sorting and open groups are back');
  ok(Math.abs(await p.evaluate(() => window.scrollY) - y) < 3, 'scrolled where it was');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/back-as-left.png') });
  await p.evaluate(() => [...document.querySelectorAll('#task-output .task-title-btn')].find(e => e.textContent.trim() === 'Login page').click()); await p.waitForTimeout(300);
  ok(await on() === 'Tree', 'opened again later: starts on Tree');
  // The path at the top goes back too
  await open('Button'); await p.evaluate(() => { const b = [...document.querySelectorAll('.app-shell button')].find(e => e.textContent.trim() === 'App dev' && e.offsetParent && !e.closest('#task-output')); b.click(); }); await p.waitForTimeout(300);
  ok((await S()).f === 'a' && await on() === 'Deadlines', 'parent in the path: as left: ' + await on());
  // A view that's gone, and Plan
  await p.evaluate(() => [...document.querySelectorAll('#task-output .task-title-btn')].find(e => e.textContent.trim() === 'Login page').click()); await p.waitForTimeout(300);
  await p.evaluate(() => { window.TreeFlowApp.getState().levelSnaps.a.activeViewId = 'gone'; }); await back();
  ok(await on() === 'Tree', 'its view was deleted meanwhile: Tree');
  await chip('Deadlines'); await open('Login page'); await p.tap('#mode-plan'); await p.waitForTimeout(250);
  const f = (await S()).f; if (f) await back();
  ok(await p.evaluate(() => window.TreeFlowApp.getState().activeViewId) === 'view-all', 'switched to Plan: back stays in Plan');
  await p.tap('#mode-execute'); await p.waitForTimeout(250);
  while ((await S()).f) await back();
  ok(await on() === 'Timeline' && !(await S()).snaps, 'main list: Timeline, nothing kept: ' + await on());
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
