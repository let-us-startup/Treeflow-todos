// A group's ⋯: show hours, show number of tasks, start folded, add task here. The total adds up the hours on the group headers.
const { chromium, devices } = require('./with-priority');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 852 }, colorScheme: 'dark' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState(); s.promptTimeTag = false;
    let n = 0; const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1 }, x);
    // The parent's own guess is 10h, its subtasks say 1h + 30m
    s.tasks = [T('par', 'Parent', { dueDate: iso(0), estimateMin: 600 }), T('k1', 'Kid one', { parentId: 'par', estimateMin: 60, dueDate: iso(0) }), T('k2', 'Kid two', { parentId: 'par', estimateMin: 30 }),
      T('tom', 'Tomorrow job', { dueDate: iso(1), estimateMin: 120 }), T('some', 'Someday job', { estimateMin: 1200 }), T('fol', 'Folder', { isFolder: true }), T('inf', 'In folder', { parentId: 'fol', dueDate: iso(1), estimateMin: 15 })];
    const V = (id, name, x) => Object.assign({ id, name, builtin: false, groupByPrimary: 'due', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: true, flatView: false, selectedTagIds: [], dueFilter: [], hiddenGroups: [], showTotal: true }, x);
    s.views.push(V('v1', 'Mine'), V('v2', 'Stat', { groupByPrimary: 'status' }));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const view = async (n) => { await p.tap('#mode-execute'); await p.waitForTimeout(150); await p.locator('#views-bar .view-chip', { hasText: n }).first().tap(); await p.waitForTimeout(250); };
  const total = async () => (await p.textContent('#task-count-pill')).trim();
  const head = (n) => p.locator('#task-output .group-header').filter({ hasText: n }).first();
  const text = async (n) => (await head(n).locator('.group-head-counts').innerText()).replace(/\s+/g, ' ').trim();
  const menu = async (n) => { await head(n).locator('.group-menu-btn').tap(); await p.waitForTimeout(200); };
  const sw = async (k) => { await p.locator(`#pick-backdrop .group-switch:has([data-opt="${k}"])`).tap(); await p.waitForTimeout(200); };
  const on = (k) => p.isChecked(`#pick-backdrop [data-opt="${k}"]`);
  const shut = async () => { await p.tap('#pick-backdrop .icon-btn'); await p.waitForTimeout(150); };
  const open = async (n) => await head(n).locator('.group-chevron.collapsed').count() === 0;
  await view('Mine');
  ok(/^1h 30m 2/.test(await text('Today')), 'a parent counts as its subtasks\' sum, not its own 10h: ' + await text('Today'));
  // Today 1h30 + Tomorrow 2h15 + No date 20h30 (the undated subtask is in Today's parent already)
  ok(/^6 tasks · 23h 45m left$/.test(await total()), 'the total adds up the groups, the same work once: ' + await total());
  await menu('No Due Date'); ok(await on('hours') && await on('count') && await on('folded'), 'switches show how it is now (later groups start folded)');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/group-menu.png') });
  await sw('hours'); ok(await p.isVisible('#pick-backdrop.open') && !(await on('hours')), 'the menu stays open'); await shut();
  ok(/^2/.test(await text('No Due Date')) && !/h/.test(await text('No Due Date')), 'no hours on its header: ' + await text('No Due Date'));
  ok(await total() === '4 tasks · 3h 45m left', 'nor in the total, and neither are its tasks: ' + await total());
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/group-hours-off.png') });
  await menu('Tomorrow'); await sw('count'); await sw('folded'); await shut();
  ok(await total() === '4 tasks · 3h 45m left', 'a header without its number still counts: ' + await total());
  ok(/^2h 15m\s*⋯$/.test(await text('Tomorrow')) && await open('Tomorrow'), 'number hidden; start folded off: opens: ' + await text('Tomorrow'));
  await menu('Today'); ok(!(await on('folded')), 'Today starts open'); await sw('folded'); await shut(); ok(!(await open('Today')), 'start folded: closes');
  ok(await p.evaluate(() => window.TreeFlowApp.viewDiffers(window.TreeFlowApp.getState().views.find(v => v.id === 'v1'))), 'the view has changes to save');
  // Not saved: gone. Saved: kept.
  await view('Stat'); await view('Mine'); ok(/20h/.test(await text('No Due Date')) && await open('Today'), 'not saved: back as it was');
  await menu('No Due Date'); await sw('hours'); await shut(); await menu('Tomorrow'); await sw('folded'); await shut(); await menu('Today'); await sw('folded'); await shut();
  await p.evaluate(() => { document.getElementById('btn-toggle-filters') && document.getElementById('btn-toggle-filters').click(); }); await p.evaluate(() => document.getElementById('btn-drawer-update-view').click()); await p.waitForTimeout(250);
  await view('Stat'); ok(/h/.test(await total()), 'another view has its own'); await view('Mine');
  ok(await total() === '4 tasks · 3h 45m left' && !(await open('Today')) && await open('Tomorrow') && !(await open('No Due Date')), 'saved with the view: hours and folds');
  await head('Today').locator('.group-header-left').tap(); await p.waitForTimeout(150); ok(await open('Today'), 'a folded group still opens with a tap');
  await p.reload(); await p.waitForTimeout(300); await view('Stat'); await view('Mine'); ok(!(await open('Today')) && await total() === '4 tasks · 3h 45m left', 'after a refresh too');
  // Hide a group: out of the total
  await menu('Tomorrow'); await p.locator('#pick-backdrop .pick-item', { hasText: 'Hide this group' }).tap(); await p.waitForTimeout(200); ok(/· 1h 30m left$/.test(await total()), 'a hidden group isn\'t in the total: ' + await total());
  // A hidden group's subtasks and parents, pulled in by what's on screen, aren't counted either
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.groupOpts = []; s.hiddenGroups = [{ spec: 'due', key: 'due::none', label: 'No Due Date' }]; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  const heads = async () => (await p.$$eval('#task-output .group-head-row .count-pill', e => e.map(x => Number(x.textContent)))).reduce((a, b) => a + b, 0);
  ok(await total() === '4 tasks · 3h 45m left' && await heads() === 4, 'the same number as the headers together: ' + await total() + ' / ' + await heads());
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.groupOpts = [{ spec: 'due', key: 'due::none', noHours: true }]; s.hiddenGroups = [{ spec: 'due', key: 'due::tomorrow', label: 'Tomorrow' }]; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  // Goals: its own three
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'some').isGoal = true; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(await total() === '2 tasks · 1h 30m left' && /20h/.test(await text('Goals')), 'Goals never count in the total, but show their own hours: ' + await total() + ' / ' + await text('Goals'));
  await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'tom'); t.isGoal = true; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(await total() === '2 tasks · 1h 30m left', 'nor does a goal whose own group is hidden: ' + await total());
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.find(t => t.id === 'tom').isGoal = false; s.tasks.find(t => t.id === 'par').isGoal = true; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(await total() === '2 tasks · 1h 30m left', 'a goal that is in Today counts there, once: ' + await total());
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'par').isGoal = false; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  await menu('Goals'); ok(await p.locator('#pick-backdrop .group-switch').count() === 3 && await p.locator('#pick-backdrop .pick-item').count() === 1 && await p.isVisible('#group-hide-some'), 'Goals: the switches and Hide some tasks'); ok(/never in the total/.test(await p.textContent('#pick-backdrop .group-switches')), 'and says so'); await sw('hours'); await sw('folded'); await shut();
  ok(/· 1h 30m left$/.test(await total()) && !/h/.test(await text('Goals')) && !(await open('Goals')), 'its hours off, folded: ' + await total());
  // A group you added: saved right away
  await p.evaluate(() => { const v = window.TreeFlowApp.getState().views.find(v => v.id === 'v1'); v.extraGroups = [{ id: 'g1', name: 'Extra', groupByPrimary: 'none', sortBy: 'manual', dueFilter: ['none'], statusFilter: [], selectedTagIds: [] }]; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(/· 21h 30m left$/.test(await total()), 'an added group counts: ' + await total());
  await menu('Extra'); await sw('hours'); await sw('folded'); await shut(); ok(/· 1h 30m left$/.test(await total()) && !/h/.test(await text('Extra')) && !(await open('Extra')), 'hours off');
  await menu('Extra'); await p.locator('#pick-backdrop .pick-item', { hasText: 'Edit' }).tap(); await p.waitForTimeout(200); await p.fill('#xg-name', 'Extra two'); await p.locator('#group-dialog .btn-primary').tap(); await p.waitForTimeout(250);
  ok(await p.evaluate(() => { const g = window.TreeFlowApp.getState().views.find(v => v.id === 'v1').extraGroups[0]; return g.name === 'Extra two' && g.noHours && g.folded; }), 'editing it keeps the switches');
  // Add task here: due, status
  await menu('Today'); await p.locator('#pick-backdrop .pick-item', { hasText: 'Add task here' }).tap(); await p.waitForTimeout(350); ok(/Today/.test(await p.textContent('#sheet-dates-chip')), 'Add task here: due today'); await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(300);
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.push({ id: 'pl', title: 'Planned', parentId: null, completed: false, status: 'planning', tagIds: [], createdAt: 99, updatedAt: 1 }); window.TreeFlowApp.render(); });
  await view('Stat'); await menu('Planning'); await p.locator('#pick-backdrop .pick-item', { hasText: 'Add task here' }).tap(); await p.waitForTimeout(350); ok(/Planning/.test(await p.textContent('#sheet-chips')), 'and the status');
  await p.fill('#task-title-input', 'New planned'); await p.tap('#btn-save-task'); await p.waitForTimeout(400); ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'New planned').status === 'planning'), 'saved with it');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
