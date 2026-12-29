// Goals go by their dates, like Priority: later ones wait under "Coming up" until their start date (or due date without a start).
const { chromium, devices } = require('./with-priority');
const path = require('path');
(async () => {
  const b = await chromium.launch(), errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); }, wd = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getDay(); };
  const wait = (ms = 200) => p.waitForTimeout(ms), G = '.extra-group[data-group-id="goals"]';
  const set = async (l) => { await p.evaluate((l) => { const s = window.TreeFlowApp.getState(); let n = 0; s.promptTimeTag = false; s.focusedTaskId = null; s.tasks = l.map(x => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: ++n, order: n, updatedAt: 1, isGoal: true, ...x })); window.TreeFlowApp.render(); }, l); await wait(); };
  const ids = (sel) => p.$$eval(sel, e => e.map(x => x.dataset.taskId).join());
  const now = () => ids(`${G} .task-list:not(.prio-coming-list):not(.left-out) .task-row`), later = () => ids(`${G} .prio-coming-list .task-row`), line = async () => (await p.$(G + ' .goals-coming')) ? (await p.innerText(G + ' .goals-coming')).replace(/\s+/g, ' ') : '';
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); await p.tap('#mode-execute'); await wait();
  await set([{ id: 'none' }, { id: 'today', dueDate: day(0) }, { id: 'over', dueDate: day(-3) }, { id: 'range', startDate: day(-2), dueDate: day(5) }, { id: 'starts', startDate: day(0), dueDate: day(9) },
    { id: 'due9', dueDate: day(9) }, { id: 'from2', startDate: day(2), dueDate: day(20) }, { id: 'startonly', startDate: day(4) },
    { id: 'repnow', dueDate: day(0), repeatDays: [wd(0)] }, { id: 'replater', dueDate: day(3), repeatDays: [wd(3)] }, { id: 'repnodate', repeatDays: [wd(5)] }, { id: 'folder', isFolder: true, dueDate: day(3) }]);
  ok(await now() === 'none,today,over,range,starts,repnow,folder', 'shown: no date, today, overdue, in its range, repeats today: ' + await now());
  ok(/^Coming up · 5/.test(await line()) && await later() === '', 'the rest behind one line: ' + await line());
  ok(await p.$eval(G + ' .group-header .count-pill', e => e.textContent) === '7', 'the number counts what shows');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t222-goals.png'), fullPage: true });
  await p.tap(G + ' .goals-coming'); await wait(); ok(await later() === 'from2,replater,startonly,repnodate,due9', 'opened, soonest first: ' + await later());
  await p.locator(G + ' .goals-coming').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t222-coming.png'), fullPage: true });
  // A repeating goal done today waits for its next day
  await set([{ id: 'rep', dueDate: day(0), repeatDays: [wd(0)] }, { id: 'x' }]);
  await p.evaluate((G) => document.querySelector(G + ' .task-row[data-task-id="rep"] .task-checkbox').click(), G); await wait(400);
  const done = p.locator('#pick-backdrop.open .pick-item', { hasText: 'today' }).first(); if (await done.count()) { await done.tap(); await wait(400); }
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks[0].dueDate) === day(7) && await now() === 'x', 'done for today: gone from today\'s goals: ' + await now());
  // Only later ones; and it comes up on its day
  await set([{ id: 'soon', dueDate: day(1) }]); ok(/No goals for today/.test(await p.innerText(G)) && await later() === 'soon', 'all waiting: says so');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t222-none.png') });
  await p.clock.install({ time: new Date(Date.now() + 86400000) }); await p.evaluate(() => window.TreeFlowApp.render()); ok(await now() === 'soon' && !(await line()), 'the next day it is up');
  // Hidden by a rule: in that line, not twice
  await p.evaluate((d) => { const s = window.TreeFlowApp.getState(); s.tasks.push({ ...s.tasks[0], id: 'hid', title: 'hid', dueDate: d }); s.groupHides = [{ spec: 'goals', key: 'goals', hide: ['s:open'] }]; window.TreeFlowApp.render(); }, day(9));
  ok(!(await line()) && /Show 2/.test(await p.innerText(G)), 'hidden goals stay in their own line');
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
