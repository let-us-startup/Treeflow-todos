const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')));
  const open = async () => { await p.tap('#btn-more'); await p.tap('#btn-open-samples'); await p.waitForTimeout(150); };
  // start from an empty list so only the sample shows
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks = []; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }); await p.reload();
  await open(); console.log('size:', await p.textContent('#sample-appdev-size'));
  await p.tap('#btn-load-sample'); await p.waitForTimeout(700);
  const s = await S(); const sm = s.tasks.filter(t => t.sample);
  const byId = new Map(s.tasks.map(t => [t.id, t])); const depth = t => { let d = 0, c = t; while (c.parentId) { d++; c = byId.get(c.parentId); } return d; };
  const roots = sm.filter(t => !t.parentId);
  console.log('loaded', sm.length, '| top level:', roots.length, '→', roots.map(t => t.title + (s.tasks.some(x => x.parentId === t.id) ? '' : ' (no subtasks)')).join(', '));
  console.log('levels:', Math.max(...sm.map(depth)) + 1, '| done:', sm.filter(t => t.completed).length, '| toast:', await p.textContent('#toast'));
  console.log('Plan rows at top level:', await p.$$eval('#task-output > .task-list > .task-node > .swipe-wrap .task-title-btn', e => e.length));
  await p.evaluate(() => window.scrollTo(0, 0)); await p.click('#btn-list-more'); await p.click('#btn-expand-collapse-all'); await p.waitForTimeout(150);
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/sp-1.png') + '' });
  await p.click('#btn-list-more'); await p.click('#btn-expand-collapse-all'); await p.waitForTimeout(100);
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time')); await p.waitForTimeout(150);
  console.log('Focus lane:', await p.$$eval('#prio-lane .task-row', r => r.map(x => x.querySelector('.task-title-btn').textContent + ' [' + x.querySelector('.prio-badge').textContent.replace('★ ', '') + ']').join(' / ')), '|', await p.textContent('#prio-lane .prio-more'));
  console.log('time groups:', await p.$$eval('#task-output > .group-section .group-header', h => h.map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ')));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/sp-2.png') + '' });
  // older version note
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); const keep = new Set(); const app = s.tasks.find(t => t.title === 'App development'); const st = [app.id]; while (st.length) { const id = st.pop(); keep.add(id); s.tasks.filter(t => t.parentId === id).forEach(t => st.push(t.id)); } s.tasks = s.tasks.filter(t => keep.has(t.id)); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await open();
  console.log('older sample note:', await p.textContent('#sample-loaded-text'));
  await p.tap('#btn-remove-sample'); await p.waitForTimeout(200); await open(); await p.tap('#btn-load-sample'); await p.waitForTimeout(500);
  console.log('after remove + load again:', (await S()).tasks.filter(t => t.sample).length);
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
