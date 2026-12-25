const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload();
  // Recreate the stuck state: drilled into Launch in Focus, "showing" saved, groups collapsed from an older version
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.hideDoneParents = true; // this test covers the optional hide filter (off by default now)
    s.tasks.find(t => t.id === 't-product-sub2').completed = true;
    s.tasks.push({ id: 'n1', title: 'Nested done step', parentId: 't-product-sub2', completed: true, tagIds: [], createdAt: Date.now(), dueDate: '', description: '' });
    s.tasks.push({ id: 'n2', title: 'Write release notes', parentId: 't-product', completed: true, tagIds: [], createdAt: Date.now(), dueDate: '', description: '' });
    s.tasks.push({ id: 'n3', title: 'Open item', parentId: 't-product', completed: false, tagIds: ['t-5m'], createdAt: Date.now(), dueDate: '', description: '' });
    const f = s.views.find(v => v.id === 'view-priority-time'); s.activeViewId = f.id;
    Object.assign(s, { groupByPrimary: f.groupByPrimary, groupBySecondary: 'none', showCompleted: false, flatView: true, showPriorityLane: true,
      focusedTaskId: 't-product', showHiddenParents: true, groupExpansionInitialized: true,
      collapsedGroupKeys: { 'tagGroup:time::t-5m': false, 'tagGroup:time::t-30m': true, 'tagGroup:time::none': true } });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  const vis = () => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent).map(x => x.querySelector('.task-title-btn').textContent.slice(0, 16) + (x.querySelector('.task-checkbox.checked') ? '✓' : '')).join(' / '));
  const note = async () => (await p.textContent('#hidden-done-note')).slice(0, 40);
  console.log('after reload:'.padEnd(16), (await note()).padEnd(42), await vis());
  for (let i = 1; i <= 3; i++) { await p.tap('#hidden-done-note'); await p.waitForTimeout(250); console.log(`tap ${i}:`.padEnd(16), (await note()).padEnd(42), await vis()); }
  // navigating resets it
  await p.tap('#btn-focus-back'); await p.waitForTimeout(150); await p.tap('.task-title-btn >> text=Launch TreeFlow v1 Release'); await p.waitForTimeout(150);
  console.log('back + in again:'.padEnd(16), (await note()).padEnd(42), await vis());
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
