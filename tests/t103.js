// Activity (was Recent): what was finished, added and changed, day by day, with totals, kinds and the usual filters.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  await p.clock.install({ time: new Date('2026-12-17T15:00:00') });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); const now = Date.now(), H = 3600000, D = 24 * H;
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: now - 60 * D, updatedAt: now - 60 * D }, x);
    s.tasks = [
      T('old', 'Old idea', { createdAt: now - 10 * D }),
      T('y', 'Finished yesterday', { completed: true, completedAt: now - D, estimateMin: 90 }),
      T('t1', 'Finished today', { completed: true, completedAt: now - 2 * H, estimateMin: 60, parentId: 'app' }),
      T('t2', 'Also today', { completed: true, completedAt: now - 3 * H, estimateMin: 30 }),
      T('app', 'App page', { completed: true, completedAt: now - 2 * H }),
      T('n', 'Made today', { createdAt: now - 2 * H }), T('m', 'Second one', { createdAt: now - H, dueDate: '2026-12-17' }),
    ];
    // as saved before the change: Recent, flat, newest first
    const v = s.views.find(v => v.id === 'view-recent'); Object.assign(v, { name: 'Recent', sortBy: 'recent', flatView: true }); delete s.activityV1;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  ok((await p.textContent('#mode-recent')).trim() === 'Activity' && await p.evaluate(() => { const v = window.TreeFlowApp.getState().views.find(v => v.id === 'view-recent'); return v.name === 'Activity' && !v.flatView; }), 'Recent is now Activity, also for an existing user');
  await p.tap('#mode-recent'); await p.click('[data-act-type="all"]'); await p.waitForTimeout(300);
  const days = () => p.$$eval('.act-day', e => e.map(d => d.querySelector('h3').textContent + ' | ' + d.querySelector('.act-sum').textContent));
  const rows = (d = 0) => p.$$eval('.act-day', (e, d) => e[d] ? [...e[d].querySelectorAll('.act-head, .act-row')].map(r => r.innerText.replace(/\s*\n\s*/g, ' / ')) : [], d);
  let d = await days(); console.log(d, await rows());
  ok(d[0] === 'Today | ✓ 2 completed · 1h 30m of work · + 2 created', 'today: count, work and created (a parent ticked with its subtasks is not counted): ' + d[0]);
  ok(d[1] === 'Yesterday | ✓ 1 completed · 1h 30m of work · + 0 created' && d.length === 2, 'yesterday: ' + d[1]);
  ok((await rows())[1] === 'Finished today / 1:00 PM · 1h · in App page', 'a row: ' + (await rows())[1]);
  ok(!(await p.isVisible('#list-more:has(#btn-expand-collapse-all:not([hidden]):not([style*=none])) #btn-list-more')) && !(await p.isVisible('#task-count-pill')), 'no fold button, no total');
  ok(!(await p.isVisible('#list-more:has(#btn-done-toggle:not([hidden]):not([style*=none])) #btn-list-more')), 'no done switch: finished tasks always show');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/activity.png') });
  // changes are recorded from now on
  await p.evaluate(() => { window.confirm = () => true; });
  const save = (src) => p.evaluate((src) => { const s = window.TreeFlowApp.getState(); new Function('s', 'T', src)(s, id => s.tasks.find(t => t.id === id)); }, src);
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('[data-task-id="n"] .row-edit-action').click()); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Made today, renamed'); await p.fill('#task-desc-input', 'note'); await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  await p.tap('#mode-recent'); await p.click('[data-act-type="all"]'); await p.waitForTimeout(200);
  let r = await rows();
  ok(r.some(x => /^Made today, renamed \/ Renamed from “Made today” · Description edited \/ 3:\d\d PM/.test(x)) && r.includes('✎ Changed · 1'), 'an edit: ' + r.join(' || '));
  // kinds
  await p.tap('[data-act-type="created"]'); await p.waitForTimeout(150);
  r = await rows(); ok(r[0] === '+ Created · 2' && r.length === 3, 'Created only: ' + r);
  await p.tap('[data-act-type="all"]'); await p.waitForTimeout(150);
  // filters
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.dueFilter = ['today']; window.TreeFlowApp.render(); });
  r = await rows(); ok(r.length === 2 && /Second one/.test(r[1]), 'Due filter applies: ' + r);
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.dueFilter = []; s.searchQuery = 'also'; window.TreeFlowApp.render(); });
  r = await rows(); ok(r.length === 2 && /Also today/.test(r[1]), 'search applies: ' + r);
  await p.evaluate(() => { window.TreeFlowApp.getState().searchQuery = ''; window.TreeFlowApp.render(); });
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#group-by-primary')) && !(await p.isVisible('#chk-flat-view')) && await p.isVisible('#drawer-due-pills'), 'Filters: only what applies here');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(200);
  // a tap opens the task, as a tree; Back returns
  await p.tap('.act-row:has-text("Finished today")'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 't1' && !(await p.$('.act-day')), 'a tap opens the task');
  await p.tap('#btn-focus-back'); await p.waitForTimeout(250); // straight back, not through its parent
  ok(!!(await p.$('.act-day')), 'Back returns to Activity');
  // older days
  ok(!/Old idea/.test(await p.textContent('#task-output')), 'last 7 days first');
  await p.tap('.act-older'); await p.waitForTimeout(200);
  ok((await days()).some(x => /^Monday, Dec 7 \| ✓ 0 completed · \+ 1 created$/.test(x)), 'older days: ' + (await days()).slice(2));
  for (let i = 0; i < 9 && await p.$('.act-older'); i++) { await p.tap('.act-older'); await p.waitForTimeout(80); }
  ok(!(await p.$('.act-older')), 'no button once everything is shown');
  // delete: one line, for the task with everything in it
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.push({ id: 'k', title: 'Kid', parentId: 'n', completed: false, tagIds: [], createdAt: Date.now(), updatedAt: Date.now() }); });
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('[data-task-id="n"] .row-edit-action').click()); await p.waitForTimeout(250);
  await p.fill('#task-desc-input', 'x'); await p.tap('#btn-save-task'); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('[data-task-id="n"] .row-edit-action').click()); await p.waitForTimeout(250);
  await p.tap('#btn-delete-task'); await p.waitForTimeout(250);
  const conf = p.locator('.modal-backdrop.open button:has-text("Delete")').last(); if (await conf.count()) { await conf.tap(); await p.waitForTimeout(250); }
  await p.tap('#mode-recent'); await p.click('[data-act-type="all"]'); await p.waitForTimeout(200);
  r = (await rows()).filter(x => /Deleted/.test(x));
  ok(r.length === 1 && /Made today, renamed \/ Deleted with 1 subtask/.test(r[0]), 'deleted: ' + r);
  // the log outlives a reload; a long day folds
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); for (let i = 0; i < 30; i++) s.tasks.push({ id: 'z' + i, title: 'Task ' + i, parentId: null, completed: false, tagIds: [], createdAt: Date.now() - i * 1000, updatedAt: 1 }); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300); await p.tap('#mode-recent'); await p.click('[data-act-type="all"]'); await p.waitForTimeout(200);
  r = await rows(); ok(r.some(x => /Deleted/.test(x)) && r.filter(x => /^Task /.test(x)).length === 10, 'kept after reload; long lists start short');
  await p.tap('.act-more:has-text("Show all 31")'); await p.waitForTimeout(150);
  ok((await rows()).filter(x => /^Task /.test(x)).length === 30, 'Show all');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits the phone');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
