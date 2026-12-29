// A priority task waits under "Coming up" until its start date (its due date when it has no start); Do it now starts it today.
const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ ...devices['iPhone 13'] }); c.setDefaultTimeout(8000); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; }, wait = (ms = 200) => p.waitForTimeout(ms);
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
  const day = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); };
  const set = async (list) => { await p.evaluate((list) => { const s = window.TreeFlowApp.getState(), n = Date.now(); s.tasks = list.map((x, i) => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n, order: i, dueDate: '', startDate: '', ...x })); s.showPriority = true; s.prioShowAll = true; window.TreeFlowApp.render(); }, list); await wait(); };
  const T = (id) => p.evaluate((i) => window.TreeFlowApp.getState().tasks.find(t => t.id === i), id);
  const top = () => p.$$eval('#prio-lane > .task-list:not(.prio-coming-list):not(.prio-done-list) .task-row', e => e.map(x => x.dataset.taskId).join()), coming = () => p.$$eval('.prio-coming-list .task-row', e => e.map(x => x.dataset.taskId).join());
  const star = async (id) => { const r = p.locator(`#prio-lane .task-row[data-task-id="${id}"]`); await r.evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(); await r.locator('.prio-action').evaluate(e => e.click()); await wait(); };
  await p.tap('#mode-execute'); await wait();
  await set([{ id: 'tom', prioRank: 1, dueDate: day(1), estimateMin: 60 }, { id: 'now', prioRank: 2, dueDate: day(0), estimateMin: 30 }, { id: 'late', prioRank: 3, dueDate: day(-2), estimateMin: 15 }, { id: 'none', prioRank: 4, estimateMin: 15 },
    { id: 'begun', prioRank: 5, startDate: day(-1), dueDate: day(5) }, { id: 'starts', prioRank: 0, startDate: day(2), dueDate: day(9) }, { id: 'onlystart', prioRank: 6, startDate: day(1) }, { id: 'done', prioRank: 7, dueDate: day(3), completed: true }, { id: 'plain', dueDate: day(1) }]);
  ok(await top() === 'now,late,none,begun', 'today, overdue, no date and begun are on top: ' + await top());
  const head = (await p.innerText('.prio-lane-head')).replace(/\s+/g, ' '); ok(/Priority 4 1h /.test(head), 'only those are counted: ' + head);
  ok(/Coming up · 3/.test(await p.innerText('.prio-coming')) && await coming() === '', 'the others wait, closed');
  await p.tap('.prio-coming'); await wait(); ok(await coming() === 'tom,onlystart,starts', 'soonest first, the same day in your order: ' + await coming());
  ok(!/Do now|#\d/.test(await p.innerText('.prio-coming-list')), 'no number while it waits');
  await star('starts'); ok(/Starts today, at #1/.test(await p.innerText('.prio-menu')) && /from/i.test(await p.innerText('.prio-menu-head')), 'its menu says from when');
  await p.tap('.prio-menu .strong'); await wait(); let t = await T('starts'); ok(t.startDate === day(0) && t.dueDate === day(9) && (await top()).startsWith('starts,now'), 'Do it now: starts today at #1, the due date stays');
  // From the box, and a jump from its row below
  await p.tap('.prio-coming'); await wait(); await p.evaluate(() => { window.TreeFlowApp.getState().collapsedGroupKeys = {}; window.TreeFlowApp.getState().groupByPrimary = 'none'; window.TreeFlowApp.render(); }); await wait();
  await p.locator('[data-prio-jump="tom"]').first().evaluate(e => e.click()); await wait(400); ok(/tom/.test(await coming()), 'its ★ below opens Coming up');
  await p.evaluate(() => document.querySelector('.prio-coming-list .task-row[data-task-id="tom"] [title^="Edit"]').click()); await wait(400); await p.tap('#sheet-chips .prop-chip:has-text("Do it now")'); await p.tap('#btn-save-task'); await wait(400);
  t = await T('tom'); ok(t.startDate === day(0) && t.dueDate === day(1) && (await top()).startsWith('tom,'), 'the same from the task box: ' + await top());
  // One that repeats: early for this round only
  const due = new Date(); due.setDate(due.getDate() + 2);
  await set([{ id: 'rep', prioRank: 1, dueDate: day(2), repeatDays: [due.getDay()] }]);
  ok(/Nothing in Priority today/.test(await p.innerText('#prio-lane')) && !(await p.$('.prio-empty-add')), 'all waiting: says so');
  if (!(await coming())) { await p.tap('.prio-coming'); await wait(); }
  await star('rep'); await p.tap('.prio-menu .strong'); await wait(); ok(await top() === 'rep', 'a repeating one comes up');
  await p.evaluate(() => document.querySelector('#prio-lane .task-row[data-task-id="rep"] .task-checkbox').click()); await wait(400); const cl = p.locator('#pick-backdrop.open .pick-item', { hasText: 'today' }).first(); if (await cl.count()) { await cl.tap(); await wait(400); }
  t = await T('rep'); ok(t.dueDate === day(9) && !t.startDate && !t.pulledStart && await top() === '', 'done: the next round waits for its own day: ' + [t.dueDate, t.startDate]);
  const undo = p.locator('button:visible', { hasText: /^Undo$/ }).first(); await undo.tap(); await wait(400); t = await T('rep'); ok(t.dueDate === day(2) && t.startDate === day(0) && t.pulledStart && await top() === 'rep', 'Undo: this round again, still on top');
  ok(!errs.length, 'no errors ' + errs); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
