const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload();
  // give Launch a nested completed subtask so there are 3 completed + 1 subtask
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.tasks.find(t => t.id === 't-product-sub2').completed = true;
    s.tasks.push({ id: 'n1', title: 'Nested done step', parentId: 't-product-sub2', completed: true, tagIds: [], createdAt: Date.now(), dueDate: '', description: '' });
    s.tasks.push({ id: 'n2', title: 'Write release notes', parentId: 't-product', completed: true, tagIds: [], createdAt: Date.now(), dueDate: '', description: '' });
    s.tasks.push({ id: 'n3', title: 'Open item', parentId: 't-product', completed: false, tagIds: [], createdAt: Date.now(), dueDate: '', description: '' });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  for (const view of ['Plan', 'Focus']) {
    await (view === 'Plan' ? p.click('#mode-plan') : p.click('#mode-execute').then(() => p.click('#views-bar >> text=By Time'))); await p.waitForTimeout(100);
    await p.click('.task-title-btn >> text=Launch TreeFlow v1 Release'); await p.waitForTimeout(200);
    const rows = () => p.$$eval('#task-output .task-row', e => e.map(x => x.querySelector('.task-title-btn').textContent.slice(0, 18) + (x.offsetParent ? '' : ' (IN COLLAPSED GROUP)')).join(' / '));
    const note = async () => (await p.$('#hidden-done-note')) ? p.textContent('#hidden-done-note') : '(no note)';
    console.log(`[${view}] drilled in. note: ${await note()}\n   rows: ${await rows()}`);
    for (let i = 0; i < 2; i++) {
      if (!(await p.$('#hidden-done-note'))) break;
      await p.click('#hidden-done-note'); await p.waitForTimeout(200);
      console.log(`   click -> note: ${await note()} | showHidden=${await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).showHiddenParents)}\n   rows: ${await rows()}`);
    }
    await p.click('#btn-focus-back'); await p.waitForTimeout(100);
  }
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
