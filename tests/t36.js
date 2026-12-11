const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  // Tasks from the table (today = day 0), plus start-only cases
  const tasks = [
    ['A range across today', -1, 5], ['B due tomorrow only', null, 1], ['C starts later', 3, 11],
    ['D overdue', -8, -2], ['E no dates', null, null], ['F due today', null, 0],
    ['G started, no due', -4, null], ['H starts in 4 days, no due', 4, null], ['I starts tomorrow, no due', 1, null],
    ['J long range', -2, 20], ['K done range', -1, 5, true]
  ];
  await p.evaluate(({ tasks, dates }) => {
    const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.tasks = tasks.map(([title, st, du, done], i) => ({ id: 'x' + i, title, parentId: null, completed: !!done, tagIds: [], createdAt: Date.now() - (100 - i) * 1000,
      startDate: st === null ? '' : dates[st], dueDate: du === null ? '' : dates[du] }));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  }, { tasks, dates: Object.fromEntries([-8, -4, -2, -1, 0, 1, 3, 4, 5, 11, 20].map(d => [d, iso(d)])) });
  await p.reload(); await p.waitForTimeout(150);
  console.log('views:', await p.$$eval('#views-bar .view-chip', c => c.map(x => x.textContent).join(' | ')));
  const groups = () => p.$$eval('#task-output > .group-section', secs => secs.map(sec => {
    const h = sec.querySelector('.group-header').textContent.replace(/\s+/g, ' ').trim();
    const rows = [...sec.querySelectorAll('.task-row')].map(r => r.querySelector('.task-title-btn').textContent.charAt(0) + ([...r.querySelectorAll('.mini-badge.range')].map(x => ' (' + x.textContent + ')').join('')));
    return `${h}${sec.querySelector('.group-body.collapsed') ? ' [closed]' : ''}: ${rows.join(', ')}`;
  }).join('\n   '));
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=Deadlines')); await p.waitForTimeout(150);
  console.log('DEADLINES (unchanged):\n   ' + await groups());
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=Timeline')); await p.waitForTimeout(150);
  console.log('TIMELINE:\n   ' + await groups());
  console.log('count pill (unique):', await p.textContent('#task-count-pill'));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/tl-1.png') + '', fullPage: false });
  // + on Today in Timeline
  await p.tap('.group-head-row:has-text("Today") .group-add-btn'); await p.waitForTimeout(200);
  console.log('+ on Today chips:', await p.$$eval('#sheet-chips .prop-chip', c => c.map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ')));
  await p.keyboard.press('Escape');
  // Group By dropdown has Timeline
  await p.tap('#btn-toggle-drawer'); console.log('group-by options:', await p.$$eval('#group-by-primary option', o => o.map(x => x.textContent).join(', '))); await p.tap('#btn-toggle-drawer');
  // existing user without Timeline gets it after Deadlines
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.views = s.views.filter(v => v.id !== 'view-timeline'); delete s.timelineV1; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(150);
  console.log('existing user views:', await p.$$eval('#views-bar .view-chip', c => c.map(x => x.textContent).join(' | ')));
  // sample in Timeline
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks = []; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }); await p.reload();
  await p.tap('#btn-more'); await p.tap('#btn-open-samples'); await p.tap('#btn-load-sample'); await p.waitForTimeout(600);
  await p.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=Timeline')); await p.waitForTimeout(200);
  console.log('sample groups:', await p.$$eval('#task-output > .group-section .group-header', h => h.map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ')), '| unique:', await p.textContent('#task-count-pill'));
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/tl-2.png') + '' });
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
