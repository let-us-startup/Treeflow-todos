const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const st = () => p.evaluate(() => {
    const modes = [...document.querySelectorAll('#top-modes .mode-btn')].map(b => b.textContent + (b.classList.contains('active') ? '*' : '')).join(' | ');
    const row = document.getElementById('subviews-row');
    const subs = row.hidden ? '(hidden)' : [...document.querySelectorAll('#views-bar .view-chip')].map(c => c.textContent.replace('×', '') + (c.classList.contains('active') ? '*' : '')).join(' | ');
    const groups = [...document.querySelectorAll('#task-output > .group-section .group-header')].map(h => h.textContent.replace(/\s+/g, ' ').trim().split(' ')[0]).join(',');
    return `${modes}  ‖ sub: ${subs}  ‖ priority: ${!!document.getElementById('prio-lane')} ‖ groups: ${groups || '(tree)'}`;
  });
  console.log('fresh start   ', await st());
  await p.tap('#mode-execute'); await p.waitForTimeout(120); console.log('Execute       ', await st());
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=Deadlines')); await p.waitForTimeout(120); console.log('› Deadlines   ', await st());
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/ex-1.png') + '' });
  await p.tap('#mode-recent'); await p.waitForTimeout(120); console.log('Recent        ', await st());
  await p.tap('#mode-execute'); await p.waitForTimeout(120); console.log('Execute again ', await st(), '(remembers Deadlines)');
  await p.tap('.task-title-btn:text-is("Launch TreeFlow v1 Release")'); await p.waitForTimeout(150);
  console.log('breadcrumb:', await p.$eval('#breadcrumbs', e => e.textContent));
  await p.tap('#breadcrumbs .crumb-btn >> nth=0');
  // Save view from Filters while in Plan
  await p.tap('#mode-plan'); await p.tap('#btn-toggle-drawer'); await p.selectOption('#group-by-primary', 'tagGroup:context');
  await p.tap('#btn-drawer-save-view'); await p.waitForTimeout(150);
  await p.fill('#saveview-name', 'by time'); await p.tap('#btn-saveview-confirm'); await p.waitForTimeout(100);
  console.log('duplicate name:', await p.textContent('#saveview-error'));
  await p.fill('#saveview-name', ''); await p.tap('#btn-saveview-confirm'); console.log('empty name:', await p.textContent('#saveview-error'));
  await p.locator('#saveview-backdrop .modal').screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/ex-2.png') + '' });
  await p.fill('#saveview-name', 'By Context'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  console.log('saved:', await st(), '| toast:', await p.textContent('#toast'));
  // delete the active saved view -> back to By Time
  console.log('no × on chips:', await p.$$eval('#views-bar .view-del', e => e.length) === 0);
  if (!(await p.isVisible('#btn-drawer-delete-view'))) { await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200); }
  await p.tap('#btn-drawer-delete-view'); await p.waitForTimeout(100);
  console.log('armed:', await p.textContent('#btn-drawer-delete-view'), '| still there:', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).views.some(v => v.name === 'By Context')));
  await p.tap('#btn-drawer-delete-view'); await p.waitForTimeout(150);
  console.log('delete on built-in, not armed:', await p.textContent('#btn-drawer-delete-view') === 'Delete view');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  console.log('deleted active:', await st());
  // existing user: old views (Focus, By Time) and on the old By Time view
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    delete s.executeV1; delete s.lastExecuteViewId;
    s.views = [ s.views.find(v => v.id === 'view-all'), { ...s.views.find(v => v.id === 'view-priority-time'), name: 'Focus' }, s.views.find(v => v.id === 'view-recent'),
      s.views.find(v => v.id === 'view-deadlines'), s.views.find(v => v.id === 'view-timeline'),
      { id: 'view-time', name: 'By Time', builtin: true, groupByPrimary: 'tagGroup:time', groupBySecondary: 'none', sortBy: 'manual', showCompleted: true, includeSubtasks: true, flatView: true, selectedTagIds: [] },
      { id: 'v-x', name: 'My errands', builtin: false, groupByPrimary: 'none', groupBySecondary: 'none', sortBy: 'manual', showCompleted: true, includeSubtasks: true, flatView: true, selectedTagIds: [] } ];
    s.activeViewId = 'view-time'; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  console.log('existing user ', await st());
  console.log('saved views  :', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).views.map(v => v.name).join(' | ')));
  await p.tap('#mode-plan'); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(100);
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/ex-3.png') + '' });
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
