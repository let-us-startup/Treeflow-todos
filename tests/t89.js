// Goals/Features views: a folder that a tag filter matches itself shows in Execute lists (flat and grouped).
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const st = window.TreeFlowApp.getState();
    st.tagGroups.push({ id: 'g-kind', name: 'Kind', mandatory: false, tags: [{ id: 'goal', name: 'Goals', color: '#f59e0b' }, { id: 'feat', name: 'Features', color: '#06b6d4' }] });
    const T = (id, title, parentId, extra = {}) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, dueDate: '', ...extra });
    st.tasks.push(
      T('PR', 'Product', null, { isFolder: true }),
      T('L', 'Launch v1', 'PR', { isFolder: true, tagIds: ['goal'] }),
      T('L1', 'Write docs', 'L', { estimateMin: 60 }),
      T('L2', 'Ship build', 'L', { tagIds: ['feat'], estimateMin: 30 }),
      T('S', 'Hit 1,000 signups', null, { tagIds: ['goal'], dueDate: '2027-01-31' }),
      T('S1', 'Ads', 'S', { completed: true }), T('S2', 'Blog', 'S'),
      T('H', 'Hiring', null, { isFolder: true }));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(st));
  });
  await p.reload(); await p.waitForTimeout(200);
  const setView = (extra) => p.evaluate((extra) => { const st = window.TreeFlowApp.getState(); const v = st.views.find(x => x.id === extra.view); localStorage.setItem('treeflow_state_v1', JSON.stringify({ ...st, activeViewId: v.id, groupByPrimary: v.groupByPrimary || 'none', groupBySecondary: v.groupBySecondary || 'none', flatView: !!extra.flat, includeSubtasks: extra.sub, selectedTagIds: extra.tags, focusedTaskId: null, showPriorityLane: false })); }, extra).then(() => p.reload()).then(() => p.waitForTimeout(250));
  const titles = () => p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()));
  await setView({ view: 'view-all', flat: true, sub: false, tags: ['goal'] });
  let t = await titles();
  ok(t.includes('Launch v1') && t.includes('Hit 1,000 signups') && t.length === 2, 'Goals (flat): the tagged folder and task only — ' + t.join(', '));
  const lrow = p.locator('#task-output .task-row', { hasText: 'Launch v1' }).first();
  ok((await lrow.innerText()).includes('Product') && /2 open/.test(await lrow.innerText()), 'folder row: path Product and "2 open"');
  ok(/1\/2 subtasks/.test(await p.locator('#task-output .task-row', { hasText: 'Hit 1,000' }).first().innerText()), 'task row: 1/2 subtasks');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/goals-view.png') });
  await setView({ view: 'view-all', flat: true, sub: false, tags: ['feat'] });
  t = await titles();
  ok(t.length === 1 && t[0] === 'Ship build', 'Features: just Ship build');
  await setView({ view: 'view-timeline', sub: false, tags: ['goal'] });
  t = await titles();
  ok(t.includes('Launch v1') && t.includes('Hit 1,000 signups'), 'grouped (Timeline) also lists the goal folder — ' + t.join(', '));
  await setView({ view: 'view-all', flat: true, sub: true, tags: [] });
  t = await titles();
  ok(!t.includes('Launch v1') && !t.includes('Hiring') && t.includes('Write docs'), 'no filter: folders stay out of lists');
  await setView({ view: 'view-all', flat: true, sub: false, tags: ['goal'] });
  await p.locator('#task-output .task-title-btn', { hasText: 'Launch v1' }).tap(); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'L', 'tapping the goal folder opens it');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
