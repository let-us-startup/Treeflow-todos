// The place picker lists tasks in the same order as the Plan view (your own order).
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    // stored in one order, arranged differently in Plan (order numbers / creation times)
    s.tasks = [T('c', 'Gamma', { createdAt: 30 }), T('a', 'Alpha', { createdAt: 10, order: 50 }), T('b', 'Beta', { createdAt: 20, order: 5 }),
      T('a2', 'A two', { parentId: 'a', createdAt: 12 }), T('a1', 'A one', { parentId: 'a', createdAt: 11 })];
    s.collapsedTaskIds = {};
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(250);
  const plan = await p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()));
  console.log('plan:  ', plan.join(' | '));
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  // expand Alpha
  await p.tap('#loc-dd-list .loc-opt:has(.loc-opt-name:text-is("Alpha")) .loc-twisty'); await p.waitForTimeout(150);
  const pick = await p.$$eval('#loc-dd-list .loc-opt:not(.recent):not(.add-row) .loc-opt-name', e => e.map(x => x.textContent.trim()).filter(t => t !== 'Top level'));
  console.log('picker:', pick.join(' | '));
  ok(plan.join() === 'Beta,Gamma,Alpha,A one,A two' && pick.join() === 'Alpha,A one,A two,Beta,Gamma', 'Plan in your own order, the picker by name at every level');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
