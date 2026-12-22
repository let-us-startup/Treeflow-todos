// Inside a task (from Execute): a "Tree" chip is selected first and shows the plain subtask tree; tapping
// another view arranges just this task's subtasks; back at the top level the earlier view comes back.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, estimateMin: 30 }, x);
    s.tasks = [T('p', 'Website', { dueDate: iso(0) }), T('k1', 'Fix header', { parentId: 'p', dueDate: iso(0) }), T('k2', 'New footer', { parentId: 'p', dueDate: iso(3) }),
      T('k3', 'Undated bit', { parentId: 'p' }), T('g', 'Grandkid', { parentId: 'k2' }), T('o', 'Other today', { dueDate: iso(0) })];
    s.views.push({ id: 'v-today', name: 'Today', builtin: false, groupByPrimary: 'timeline', groupBySecondary: 'none', sortBy: 'dueAsc', showCompleted: false, includeSubtasks: true, flatView: true, selectedTagIds: [], dueFilter: ['today'] });
    s.activeViewId = 'v-today'; s.lastExecuteViewId = 'v-today';
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  await p.tap('#views-bar .view-chip:has-text("Today")'); await p.waitForTimeout(250);
  const chips = () => p.$$eval('#views-bar .view-chip', els => els.map(e => (e.classList.contains('active') ? '*' : '') + e.textContent.trim()).join(','));
  const shown = () => p.$$eval('#task-output .task-title-btn', els => els.filter(e => e.offsetParent !== null).map(e => e.textContent.trim()).join(','));
  const headers = () => p.$$eval('#task-output .group-header', els => els.length);
  ok(!/Tree/.test(await chips()), 'top level: no Tree chip: ' + await chips());
  ok(!(await shown()).includes('New footer'), 'Today view hides later work: ' + await shown());
  // Drill into Website
  await p.locator('#task-output .task-title-btn', { hasText: /^Website$/ }).first().tap(); await p.waitForTimeout(300);
  ok((await chips()).startsWith('*Tree,'), 'inside: Tree chip first and selected: ' + await chips());
  const tree = await shown();
  ok(['Fix header', 'New footer', 'Undated bit'].every(t => tree.includes(t)) && !tree.includes('Other today'), 'Tree shows all of this task\'s subtasks: ' + tree);
  ok(await headers() === 0, 'Tree: no group headers');
  ok(!(await p.isVisible('#filter-badge-dot.visible')), 'Tree: no "filters changed" dot');
  // Pick Today inside the task
  await p.tap('#views-bar .view-chip:has-text("Today")'); await p.waitForTimeout(250);
  const today = await shown();
  ok(today.includes('Fix header') && !today.includes('New footer') && !today.includes('Other today'), "Today inside: only this task's subtasks due today: " + today);
  await p.tap('#views-bar .view-chip:has-text("Tree")'); await p.waitForTimeout(250);
  ok((await shown()).includes('New footer'), 'back to Tree: all subtasks');
  // Filters dialog note on Tree, no Save
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(/Tree/.test(await p.textContent('#drawer-scope-note')) && await p.isHidden('#btn-drawer-update-view'), 'Tree: note, no Save');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  // Deeper: starts on Tree again; survives a reload
  await p.tap('#views-bar .view-chip:has-text("Today")'); await p.waitForTimeout(200);
  await p.locator('#task-output .task-title-btn', { hasText: /^Fix header$/ }).first().tap(); await p.waitForTimeout(300);
  ok((await chips()).startsWith('*Tree,'), 'deeper task starts on Tree: ' + await chips());
  await p.reload(); await p.waitForTimeout(300);
  ok((await chips()).startsWith('*Tree,'), 'reload keeps Tree inside the task: ' + await chips());
  // Back to the top level: Today comes back with its filter
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(300);
  ok(!/Tree/.test(await chips()) && /\*Today/.test(await chips()), 'top level: back on Today: ' + await chips());
  ok(!(await shown()).includes('New footer') && (await shown()).includes('Other today'), 'Today filter is back: ' + await shown());
  // Plan mode is unchanged: no Tree chip row
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  await p.locator('#task-output .task-title-btn', { hasText: /^Website$/ }).first().tap(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().activeViewId) === 'view-all', 'Plan inside a task stays Plan');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
