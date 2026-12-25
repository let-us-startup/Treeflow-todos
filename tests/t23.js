const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
  // existing user with the old name, currently on Recent
  await p.evaluate(() => { localStorage.clear(); });
  await p.reload();
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.views.find(v => v.id === 'view-all').name = 'All Tasks'; delete s.planV1; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(150);
  const st = () => p.evaluate(() => ({
    chips: [...document.querySelectorAll('#views-bar .view-chip')].map(c => c.textContent + (c.classList.contains('active') ? '*' : '')).join(' | '),
    heading: document.getElementById('active-view-heading').textContent + (document.getElementById('active-view-heading').classList.contains('sr-only') ? ' (hidden)' : ''),
    sw: [...document.querySelectorAll('#mode-switch .mode-btn')].map(b => b.textContent + (b.classList.contains('active') ? '*' : '')).join(' | '),
    lane: !!document.getElementById('prio-lane'), tree: !!document.querySelector('.task-children')
  }));
  console.log('start (Plan):', JSON.stringify(await st()));
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time')); await p.waitForTimeout(150); console.log('tap Focus:   ', JSON.stringify(await st()));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/mode-focus.png') + '', clip: { x: 0, y: 150, width: 390, height: 260 } });
  await p.tap('#mode-plan'); await p.waitForTimeout(150); console.log('tap Plan:    ', JSON.stringify(await st()));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/mode-plan.png') + '', clip: { x: 0, y: 150, width: 390, height: 260 } });
  await p.tap('#mode-recent'); await p.waitForTimeout(150); console.log('chip Recent: ', JSON.stringify(await st()));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/mode-recent.png') + '', clip: { x: 0, y: 150, width: 390, height: 260 } });
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time')); await p.tap('.task-title-btn >> text=Launch TreeFlow v1 Release'); await p.waitForTimeout(150);
  console.log('drilled crumb:', await p.$eval('#breadcrumbs', e => e.textContent));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
