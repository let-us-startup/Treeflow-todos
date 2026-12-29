// Groups added to a view, under Priority: their own filters (Goals inside Today), saved with the view.
const { chromium, devices } = require('./with-priority');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 800 }, colorScheme: 'dark' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState(); s.promptTimeTag = false;
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tagGroups = [{ id: 'g1', name: 'Goals', tags: [{ id: 'goal', name: 'goals', color: '#22c55e' }] }, { id: 'g2', name: 'Feature', tags: [{ id: 'feat', name: 'chat', color: '#38bdf8' }] }];
    s.tasks = [T('a', 'Launch app v1', { tagIds: ['goal'], estimateMin: 60 }), T('a1', 'Store listing', { parentId: 'a', dueDate: iso(0), estimateMin: 60 }), T('b', '100 paying customers', { tagIds: ['goal'], dueDate: iso(0), estimateMin: 30 }),
      T('c', 'Reply to emails', { dueDate: iso(0), estimateMin: 30 }), T('d', 'Later thing', { dueDate: iso(20) }), T('e', 'Old goal', { tagIds: ['goal'], completed: true, completedAt: 5 })];
    s.views.push({ id: 'vt', name: 'Today', builtin: false, groupByPrimary: 'none', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: false, flatView: true, selectedTagIds: [], dueFilter: ['today'], hiddenGroups: [] });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  const chip = async (n) => { await p.locator('#views-bar .view-chip', { hasText: n }).first().tap(); await p.waitForTimeout(250); };
  await chip('Today');
  const G = '#task-output .extra-group:not([data-group-id="goals"])'; // (Goals has its own tests)
  const rows = (sel) => p.$$eval(sel + ' .task-title-btn', e => e.map(x => x.textContent.trim()).join(','));
  const names = () => p.$$eval(G + ' > .group-header .group-header-left', e => e.map(x => x.textContent.trim()).join(','));
  const pill = async () => (await p.textContent('#task-count-pill')).trim();
  const view = () => p.evaluate(() => (window.TreeFlowApp.getState().views.find(v => v.id === 'vt').extraGroups || []).map(g => g.name).join(','));
  const main = () => rows('#task-output > .task-list');
  const tap = async (s) => { await p.locator(s).first().tap(); await p.waitForTimeout(200); };
  const before = await main(); const wasPill = await pill();
  await p.locator('#btn-add-view-group').scrollIntoViewIfNeeded(); await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/add-group-end.png') });
  ok(await p.isVisible('#btn-add-view-group') && await p.evaluate(() => { const a = document.getElementById('btn-add-view-group'); return a.parentElement.className === 'list-end-actions' && a.previousElementSibling.textContent.includes('Add Task') && getComputedStyle(a).position === 'static' && getComputedStyle(a.parentElement).position === 'static'; }), 'Add group sits at the end of the list, beside Add Task');
  // The dialog
  await tap('#btn-add-view-group');
  ok(await p.isVisible('#group-dialog.open') && (await p.textContent('#group-dialog .modal-title')) === 'Add group', 'dialog opens');
  const opts = (id) => p.$$eval(id + ' option', e => e.slice(1).map(x => x.value).join());
  ok(await opts('#xg-group-by') === await opts('#group-by-primary') && await opts('#xg-sort') === await opts('#sort-by'), 'same grouping and sort choices as Filters & Grouping');
  await tap('#group-dialog .btn-primary'); ok(await p.isVisible('#group-dialog .view-name-error') && await view() === '', 'nothing picked: asks for a filter');
  await p.fill('#xg-name', 'Goals'); await tap('#group-dialog .tag-pill:has-text("Goals: goals")');
  ok(await p.inputValue('#xg-name') === 'Goals' && await p.locator('#group-dialog .tag-pill.selected').count() === 1, 'tag picked, name kept');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/add-group.png') });
  await tap('#group-dialog .btn-primary');
  ok(!(await p.isVisible('#group-dialog.open')) && await names() === 'Goals', 'added: ' + await names());
  ok(await rows(G) === 'Launch app v1,100 paying customers', 'goals with any due date, no subtasks, no finished ones: ' + await rows(G));
  ok(await main() === before, 'the view itself is unchanged: ' + await main());
  ok(/^3 tasks/.test(wasPill) && /^4 tasks/.test(await pill()), 'a goal due today is counted once: ' + wasPill + ' → ' + await pill());
  ok(await p.evaluate(() => { const s = window.TreeFlowApp.getState(); return s.selectedTagIds.length === 0 && s.dueFilter.join() === 'today' && s.sortBy === 'manual'; }) && await p.evaluate(() => !document.getElementById('filter-badge-dot').classList.contains('visible')), 'the view\'s filters are untouched');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/view-group.png') });
  // Saved with the view, only that view
  await p.reload(); await p.waitForTimeout(300); await p.tap('#mode-execute'); await p.waitForTimeout(150); await chip('Today'); ok(await names() === 'Goals', 'still there after a reload');
  await chip('Timeline'); ok(await names() === '' && await p.isVisible('#btn-add-view-group'), 'other views have their own'); await chip('Today');
  await p.tap('#mode-plan'); await p.waitForTimeout(150); ok(!(await p.isVisible('#btn-add-view-group')) && await names() === '', 'not in Plan'); await p.tap('#mode-execute'); await p.waitForTimeout(150); await chip('Today');
  // Fold
  await tap(G + ' > .group-header'); ok(!(await p.isVisible(G + ' .task-row')), 'folds'); await tap(G + ' > .group-header'); ok(await p.isVisible(G + ' .task-row'), 'and opens');
  // A second one: grouped, named by itself
  await tap('#btn-add-view-group'); await p.selectOption('#xg-group-by', 'timeline'); await tap('#group-dialog .due-pill[data-due="none"]'); await tap('#group-dialog .btn-primary');
  ok(await names() === 'Goals,No date', 'no name typed: named after its filter: ' + await names());
  ok(await p.locator(G + ' .extra-sub').count() === 1 && /No dates/.test(await p.textContent(G + ' .extra-sub .group-header')), 'grouped inside');
  // Menu
  const menu = async (n, item) => { await p.locator(G, { hasText: n }).last().locator('> .group-header .group-menu-btn').tap(); await p.waitForTimeout(200); await p.locator('#pick-backdrop .pick-item', { hasText: item }).tap(); await p.waitForTimeout(250); };
  await menu('No date', 'Move up'); ok(await names() === 'No date,Goals' && await view() === 'No date,Goals', 'Move up');
  await p.locator(G).nth(1).locator('> .group-header .group-menu-btn').tap(); await p.waitForTimeout(200); await p.locator('#pick-backdrop .pick-item', { hasText: 'Edit' }).tap(); await p.waitForTimeout(250);
  ok(await p.inputValue('#xg-name') === 'Goals' && await p.locator('#group-dialog .tag-pill.selected').count() === 1, 'Edit: filled in');
  await p.fill('#xg-name', 'Big goals'); await tap('#group-dialog .btn-primary'); ok(await names() === 'No date,Big goals', 'renamed: ' + await names());
  await p.locator(G).nth(0).locator('> .group-header .group-menu-btn').tap(); await p.waitForTimeout(200); await p.locator('#pick-backdrop .pick-item', { hasText: 'Remove' }).tap(); await p.waitForTimeout(250);
  ok(await names() === 'Big goals' && await p.evaluate(() => window.TreeFlowApp.getState().tasks.length) === 6, 'Remove: the group goes, the tasks stay');
  await p.tap('#toast .toast-undo'); await p.waitForTimeout(250); ok(await names() === 'No date,Big goals', 'Undo');
  // Escape and Cancel change nothing
  await tap('#btn-add-view-group'); await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok(!(await p.isVisible('#group-dialog.open')), 'Escape closes');
  await tap('#btn-add-view-group'); await tap('#group-dialog [data-x="cancel"]'); ok(await names() === 'No date,Big goals', 'Cancel adds nothing');
  // Nothing due today: groups still show; searching: they don't
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.forEach(t => { if (t.id !== 'd') t.dueDate = ''; }); window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(await p.isVisible('.empty-state') && /Launch app v1/.test(await rows(G)), 'an empty view still shows its groups');
  await p.evaluate(() => { window.TreeFlowApp.getState().searchQuery = 'later'; window.TreeFlowApp.render(); }); ok(await names() === '' && !(await p.isVisible('#btn-add-view-group')), 'not while searching');
  await p.evaluate(() => { window.TreeFlowApp.getState().searchQuery = ''; window.TreeFlowApp.render(); });
  // Tapping a goal opens it
  await p.locator(G + ' .task-title-btn', { hasText: 'Launch app v1' }).last().tap(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'a' && !(await p.isVisible('#btn-add-view-group')), 'tap a goal: opens it');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
