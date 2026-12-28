// A search looks at every task of everyone, whatever was filtered; views and people narrow it. When it ends, all is as it was.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const d = new Date(), iso = (k) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
    const T = (id, title, x) => st.tasks.push({ id, title, parentId: null, completed: false, tagIds: [], createdAt: st.tasks.length + 1, updatedAt: 1, order: st.tasks.length, ...x });
    T('old', 'Invoice old', { completed: true, completedAt: Date.now() - 9e8 }); T('p', 'Office', {}); T('today', 'Send invoice', { parentId: 'p', dueDate: iso(0), assigneeUid: a[0] }); T('late', 'Invoice template', { assigneeUid: a[1], dueDate: iso(40) }); T('none', 'Invoice idea', {}); T('kid', 'Write it', { parentId: 'late' }); T('x', 'Other', { assigneeUid: a[0], dueDate: iso(0) });`, [ua, ub]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 7));
  const ids = (p = A) => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent).map(x => x.dataset.taskId).join()), chip = async () => (await A.innerText('#person-filter-chip')).replace(/\s+/g, ' ').trim(), active = () => A.$$eval('#views-bar .view-chip.active', e => e.map(x => x.textContent.trim()).join());
  const place = () => A.evaluate(() => { const s = window.TreeFlowApp.getState(); return JSON.stringify([s.activeViewId, s.focusedTaskId || null, s.personFilter, !!s.weekFilter, s.dueFilter, s.statusFilter, s.groupByPrimary, s.showCompleted, s.lastExecuteViewId, s.treeForTaskId || null, s.collapsedGroupKeys, s.searchQuery, !!s.searchBack, !!s.searchPaused, document.body.innerText.includes('Workload')]); });
  const find = async (q) => { if (await A.isHidden('#search-bar')) await A.tap('#btn-search-toggle'); await A.fill('#search-input', q); await wait(250); };
  await A.evaluate(() => { window.TreeFlowApp.getState().planHideDoneV1 = true; }); // (a one-time step of a first start)
  // Execute, my tasks, only what's due today
  await A.click('#mode-execute'); await wait(150); await A.click('#views-bar .view-chip:has-text("Timeline")'); await A.evaluate((u) => { const s = window.TreeFlowApp.getState(); s.personFilter = u; s.dueFilter = ['today']; window.TreeFlowApp.render(); }, ua); await wait(200);
  const was = await place(), rows = await ids(); ok(rows === 'today,x' || rows === 'x,today', 'mine, today: ' + rows);
  await find('invoice'); ok(await ids() === 'today,late,none,old', "everyone's, any date, finished last: " + await ids()); ok(await active() === 'All tasks' && /Everyone/.test(await chip()), 'All tasks · ' + await chip()); await shot(A, 't187-all');
  ok(await A.evaluate(() => document.activeElement.id === 'search-input') && await A.getAttribute('#mode-execute', 'aria-pressed') === 'true', 'still typing, Execute still lit');
  // Narrow it down
  await A.tap('#views-bar .view-chip:has-text("Deadlines")'); await wait(250); ok(await active() === 'Deadlines' && !(await ids()).includes('old'), 'a view: only what is in it: ' + await ids()); await find('invoic'); ok(await active() === 'Deadlines', 'it stays while the words change');
  await A.evaluate((u) => { window.TreeFlowApp.getState().personFilter = u; window.TreeFlowApp.render(); }, ub); await wait(150); ok(await ids() === 'late', 'and a person: ' + await ids()); await A.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); });
  await A.tap('#views-bar .view-chip:has-text("All tasks")'); await wait(200); ok(await ids() === 'today,late,none,old', 'All tasks again');
  // Filters: nothing to save here
  await A.tap('#btn-toggle-drawer'); await wait(200); ok(await A.isHidden('#btn-drawer-update-view') && await A.isHidden('#btn-drawer-team-view') && /comes back as it was/.test(await A.innerText('#drawer-scope-note')), 'nothing to save'); await A.tap('#btn-close-drawer'); await wait(200);
  // Open one, look inside, back: the search is still there
  await A.locator('.task-row[data-task-id="late"] .task-title-btn').tap(); await wait(300); ok(await A.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'late' && /kid/.test(await ids()) && await A.isHidden('#search-bar'), 'opened as a normal page: ' + await ids());
  // a search from there and back
  await find('other'); ok(await ids() === 'x', 'searching inside a task finds everything'); await A.tap('#search-clear'); await wait(250); ok(await A.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'late', '✕: in that task again');
  await A.tap('#btn-focus-back'); await wait(300); ok(await A.inputValue('#search-input') === 'invoic' && await ids() === 'today,late,none,old' && await A.evaluate(() => document.activeElement.id !== 'search-input'), 'back: the search, without the keyboard');
  // Reload in the middle, then ✕
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.viewsLoaded.personal)); await wait(800); ok(await ids() === 'today,late,none,old' && await A.isVisible('#search-bar'), 'after a reload: ' + await ids());
  await A.tap('#search-clear'); await wait(250); ok(await place() === was && await ids() === rows && await A.isHidden('#search-bar'), '✕: exactly as it was' + (await place() === was ? '' : ' ' + await place() + ' / ' + was));
  // Cleared by hand
  await find('idea'); ok(await ids() === 'none', 'found'); await A.fill('#search-input', ''); await wait(250); ok(await place() === was && await ids() === rows && await A.isVisible('#search-bar') && await A.evaluate(() => document.activeElement.id === 'search-input'), 'text removed: as it was, the box stays'); await A.keyboard.press('Escape'); await wait(150);
  // A tab leaves it
  await find('idea'); await A.tap('#mode-plan'); await wait(250); ok(await A.isHidden('#search-bar') && (await ids()).includes('x') && await A.isHidden('#subviews-row'), 'Plan: the search is over'); await A.tap('#mode-execute'); await wait(200);
  // From the Team tab, and a new task from the search
  await A.tap('#mode-team'); await wait(300); await find('idea'); ok(await ids() === 'none', 'from the Team tab too'); await A.tap('#search-clear'); await wait(300); ok(await A.isVisible('#team-page'), 'and back there'); await A.tap('#mode-plan'); await wait(200);
  await find('idea'); await A.tap('#fab-add-task'); await wait(350); await A.fill('#task-title-input', 'Brand new'); await A.tap('#btn-save-task'); await wait(600); ok(await A.isVisible('.tbx-frame') && /Added to/.test(await A.innerText('#tbx-title')), 'created: ' + await A.innerText('#tbx-title')); await A.tap('.tbx-close'); await wait(300); ok(await ids() === 'none' && await A.inputValue('#search-input') === 'idea', 'closed: the search again'); await A.tap('#search-clear');
  ok(await B.evaluate(() => { const s = window.TreeFlowApp.getState(); return !s.searchBack && s.views.every(v => v.name !== 'All tasks'); }), 'nothing of it reaches the team');
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
