// Due filter: Today (due today or overdue), This week, No date. Saved views keep it.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  // Always a Wednesday: on a Sunday the end of the week is today
  const wed = new Date(); wed.setDate(wed.getDate() - (wed.getDay() + 6) % 7 + 2); await p.clock.install({ time: wed });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, estimateMin: 60 }, x);
    // "Later" is 30 days out: never this week. "Sunday" is the last day of this week.
    const dow = (new Date().getDay() + 6) % 7; // Mon=0
    s.tasks = [T('a', 'Due today', { dueDate: iso(0) }), T('b', 'Overdue one', { dueDate: iso(-2) }), T('c', 'End of week', { dueDate: iso(6 - dow) }),
      T('d', 'Later', { dueDate: iso(30) }), T('e', 'Someday', { dueDate: '' }), T('f', 'Done today', { dueDate: iso(0), completed: true }),
      // Ranges: started already and due later (in progress), started with no due date (ongoing), starts later (not yet)
      T('g', 'Range task', { startDate: iso(-2), dueDate: iso(3) }), T('h', 'Ongoing', { startDate: iso(-1), dueDate: '' }), T('i', 'Future range', { startDate: iso(40), dueDate: iso(45) })];
    s.showCompleted = false;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const shown = () => p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()).sort().join(','));
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  const pills = await p.$$eval('#drawer-due-pills .due-pill', els => els.map(e => e.textContent).join(','));
  ok(pills === 'Today,This week,No date', 'drawer has Due chips: ' + pills);
  await p.tap('#drawer-due-pills [data-due="today"]'); await p.waitForTimeout(200);
  ok(await shown() === 'Due today,Ongoing,Overdue one,Range task', 'Today: due today + overdue + in progress: ' + await shown());
  ok(/^4 tasks · 4h left/.test((await p.textContent('#task-count-pill')).trim()), 'top pill counts today only: ' + await p.textContent('#task-count-pill'));
  ok(await p.isVisible('#filter-badge-dot.visible'), 'filter dot on');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/due-filter.png') });
  await p.tap('#drawer-due-pills [data-due="today"]'); await p.tap('#drawer-due-pills [data-due="week"]'); await p.waitForTimeout(200);
  ok(await shown() === 'Due today,End of week,Ongoing,Overdue one,Range task', 'This week: ' + await shown());
  await p.tap('#drawer-due-pills [data-due="none"]'); await p.waitForTimeout(200);
  ok(await shown() === 'Due today,End of week,Ongoing,Overdue one,Range task,Someday', 'This week + No date: ' + await shown());
  await p.tap('#drawer-due-pills [data-due="week"]'); await p.tap('#drawer-due-pills [data-due="none"]'); await p.waitForTimeout(200);
  ok(await shown() === 'Due today,End of week,Future range,Later,Ongoing,Overdue one,Range task,Someday', 'off: everything open again');

  // In Execute, save a "Today" view from the drawer; it keeps the filter
  await p.tap('#btn-close-drawer').catch(() => {}); await p.waitForTimeout(200);
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#drawer-due-pills [data-due="today"]'); await p.waitForTimeout(150);
  await p.tap('#btn-drawer-save-view'); await p.waitForTimeout(200);
  await p.fill('#saveview-name', 'Today'); await p.tap('#btn-saveview-confirm'); await p.waitForTimeout(300);
  const v = await p.evaluate(() => window.TreeFlowApp.getState().views.find(x => x.name === 'Today'));
  ok(v && JSON.stringify(v.dueFilter) === '["today"]', 'saved view keeps the Due filter');
  ok(!(await p.isVisible('#filter-badge-dot.visible')), 'on the saved view, no "changed" dot');
  await p.reload(); await p.waitForTimeout(300);
  ok(await shown() === 'Due today,Ongoing,Overdue one,Range task', 'reopens on Today after reload: ' + await shown());
  // Execute: the overall count pill is always hidden, even on a filtered view
  ok(!(await p.isVisible('#task-count-pill')), 'Execute with the Today filter: no pill');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#drawer-due-pills [data-due="today"]'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#task-count-pill')), 'Execute without a Due filter: no overall pill');
  await p.tap('#btn-close-drawer').catch(() => {}); await p.waitForTimeout(200);
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#task-count-pill')), 'Plan: no pill');
  // Filters open as a dialog: tapping outside, ✕ or Esc closes it, and it doesn't reopen on reload
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(await p.isVisible('#filter-dialog.open #filter-drawer'), 'filters open as a dialog');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/filter-dialog.png') });
  await p.mouse.click(10, 10); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#filter-dialog.open')), 'tap outside closes it');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#btn-x-drawer'); await p.waitForTimeout(150);
  ok(!(await p.isVisible('#filter-dialog.open')), '✕ closes it');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(!(await p.isVisible('#filter-dialog.open')), 'Esc closes it');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.reload(); await p.waitForTimeout(300);
  ok(!(await p.isVisible('#filter-dialog.open')), 'not open again after reload');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `✗ ${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
