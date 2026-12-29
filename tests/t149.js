// Mark as goal: a Goals area under Priority, and the goal above every task under it, however deep.
const { chromium, devices } = require('./with-priority');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 852 }, colorScheme: 'dark' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => {
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const s = window.TreeFlowApp.getState(); s.promptTimeTag = false;
    let n = 0; const T = (id, title, parentId, x) => Object.assign({ id, title, parentId, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1 }, x);
    s.tasks = [T('w', 'Work', null), T('a', 'Launch app v1', 'w'), T('pg', 'Tasks page', 'a'), T('an', 'Animations', 'pg'), T('x', 'Points animation repeats', 'an', { dueDate: today, estimateMin: 30, prioRank: 1 }),
      T('st', 'Store listing', 'a', { dueDate: today }), T('o', 'Buy milk', null, { dueDate: today })];
    s.views.push({ id: 'vt', name: 'Today', builtin: false, groupByPrimary: 'none', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: false, flatView: true, selectedTagIds: [], dueFilter: ['today'], hiddenGroups: [] });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const G = '.extra-group[data-group-id="goals"]';
  const today = async () => { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; window.TreeFlowApp.render(); }); await p.tap('#mode-execute'); await p.waitForTimeout(150); await p.locator('#views-bar .view-chip', { hasText: 'Today' }).first().tap(); await p.waitForTimeout(250); };
  const row = (id, root = '#task-output > .task-list') => p.locator(`${root} .task-row[data-task-id="${id}"]`).first();
  const lines = async (id, root) => (await row(id, root).locator('.row-path').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).join(' | ');
  const goals = () => p.$$eval(G + ' .task-title-btn', e => e.map(x => x.textContent.trim()).join(','));
  await today();
  ok(await p.locator(G + ' .goal-hints').count() === 1 && await goals() === '' && /^Work ›/.test(await lines('x')), 'no goals yet: it asks for one, the path as before: ' + await lines('x'));
  // Mark it in the task's sheet
  const sheetFor = async (title) => { await p.tap('#mode-plan'); await p.waitForTimeout(200); await p.evaluate((t) => { const n = [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent.trim() === t); n.querySelector('[title="Edit task"]').click(); }, title); await p.waitForTimeout(300); };
  await sheetFor('Launch app v1');
  const chips = await p.$$eval('#sheet-chips .prop-chip', e => e.map(x => x.textContent.trim()));
  ok(!chips.some(c => /Goal/.test(c)) && /More/.test(chips.at(-1)), 'in More: ' + chips.join(' | '));
  await p.tap('#sheet-more-chip'); await p.tap('#more-goal'); ok(await p.getAttribute('#sheet-goal-chip', 'aria-pressed') === 'true' && /✓ Goal/.test(await p.textContent('#sheet-goal-chip')), 'one tap marks it');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/goal-chip.png') });
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  await today();
  ok(await goals() === 'Launch app v1', 'Goals area, though it has no due date: ' + await goals());
  ok(await p.evaluate((G) => document.querySelector(G).previousElementSibling.id === 'prio-lane', G) && await p.locator(G + ' .group-menu-btn').count() === 1, 'right under Priority, with its ⋯');
  ok(await lines('x') === 'Work | 🎯 Launch app v1 | Tasks page › Animations', 'three levels down: where the goal lives, the goal, then the path below it: ' + await lines('x'));
  ok(await lines('st') === 'Work | 🎯 Launch app v1', 'directly under it: nothing below the goal: ' + await lines('st'));
  ok(await lines('o') === '', 'a task with no goal: nothing');
  ok(/^Work \| 🎯 Launch app v1/.test(await lines('x', '#prio-lane')), 'in Priority too');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/goals.png') });
  // A goal inside a goal
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'pg').isGoal = true; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(await lines('x') === 'Work › Launch app v1 | 🎯 Tasks page | Animations' && await lines('st') === 'Work | 🎯 Launch app v1', 'nearest goal wins: ' + await lines('x'));
  ok(await goals() === 'Launch app v1,Tasks page' && await lines('pg', G) === 'Work | 🎯 Launch app v1', 'the smaller goal shows the bigger one: ' + await lines('pg', G));
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'pg').isGoal = false; window.TreeFlowApp.render(); });
  // Tap a part above the goal; a goal at the top level has nothing above it
  await row('x').locator('.row-path:not(.row-goal) button', { hasText: 'Work' }).tap(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'w', 'tap the path above: opens that task'); await today();
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'a').parentId = null; window.TreeFlowApp.render(); });
  ok(await lines('st') === '🎯 Launch app v1', 'goal at the top level: no line above'); await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'a').parentId = 'w'; window.TreeFlowApp.render(); });
  // Tap the goal line
  await row('x').locator('.row-goal button').tap(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'a', 'tap it: opens the goal');
  ok(await p.locator('.row-goal').count() === 0 && await p.locator(G).count() === 0, 'inside the goal: no goal lines, no Goals area');
  // Grouped view and Plan
  await today(); await p.locator('#views-bar .view-chip', { hasText: 'Timeline' }).first().tap(); await p.waitForTimeout(250);
  ok(await p.locator(G).count() === 1 && await p.locator('.group-section:not(.extra-group) .row-goal').count() >= 1, 'every Execute view');
  await p.tap('#mode-plan'); await p.waitForTimeout(200); ok(await p.locator(G).count() === 0 && await p.locator('.row-goal').count() === 0, 'Plan tree: neither');
  // Done
  await today(); await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'a'); t.completed = true; t.completedAt = Date.now(); window.TreeFlowApp.render(); }); ok(await goals() === '', 'finished goal: hidden with completed tasks');
  await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'a'); t.completed = false; window.TreeFlowApp.render(); });
  // A new task as a goal, a folder as a goal, a subtask as a goal
  await p.evaluate(() => document.getElementById('fab-add-task').click()); await p.waitForTimeout(250); await p.fill('#task-title-input', 'Get 100 customers'); await p.tap('#sheet-more-chip'); await p.tap('#more-folder'); await p.tap('#sheet-more-chip'); await p.tap('#more-goal'); await p.tap('#btn-save-task'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.title === 'Get 100 customers'); return t.isGoal && t.isFolder; }), 'a new folder can be a goal');
  if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(250); }
  await today(); ok(/Get 100 customers/.test(await goals()), 'and shows in Goals: ' + await goals());
  // Unmark
  await sheetFor('Launch app v1'); await p.tap('#sheet-goal-chip'); await p.tap('#btn-save-task'); await p.waitForTimeout(300); await today();
  ok(await goals() === 'Get 100 customers' && /^Work ›/.test(await lines('x')), 'unmarked: gone from both places');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
