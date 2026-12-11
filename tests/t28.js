const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  // This test covers the optional "Hide completed tasks (incl. parents…)" filter, which is now off by default.
  await p.addInitScript(() => { try { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); if (s) { s.hideDoneParents = true; s.keepDoneParentsV1 = true; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); } } catch (_) {} });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')));
  const open = async () => { await p.tap('#btn-more'); await p.tap('#btn-open-samples'); await p.waitForTimeout(150); };
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time')); await p.waitForTimeout(100);
  const before = (await S()).tasks.length;
  await open(); console.log('1 menu:', await p.$$eval('#more-menu .more-item', e => e.map(x => x.textContent).join(' | ')), '| size:', await p.textContent('#sample-appdev-size'), '| button:', await p.textContent('#btn-load-sample'));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/s-1.png') + '' });
  await p.tap('#btn-load-sample'); await p.waitForTimeout(700);
  let s = await S();
  const sample = s.tasks.filter(t => t.sample === 'app-dev');
  const byId = new Map(s.tasks.map(t => [t.id, t]));
  const depth = t => { let d = 0, c = t; while (c.parentId) { d++; c = byId.get(c.parentId); } return d; };
  const tagName = id => s.tagGroups.flatMap(g => g.tags).find(t => t.id === id)?.name;
  console.log('2 loaded:', sample.length, 'tasks (total', before, '->', s.tasks.length + ') | levels:', Math.max(...sample.map(depth)) + 1, '| done:', sample.filter(t => t.completed).length, '| view:', await p.textContent('#active-view-heading'), '| toast:', await p.textContent('#toast'));
  console.log('  tag groups:', s.tagGroups.map(g => g.name + '(' + g.tags.length + ')').join(' '), '| tags reused existing ids:', sample.every(t => t.tagIds.every(id => !id.startsWith('s-t-'))));
  const today = new Date(); const iso = d => { const x = new Date(today); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
  const due = sample.filter(t => t.dueDate && !t.completed);
  console.log('  due: overdue', due.filter(t => t.dueDate < iso(0)).length, '| today', due.filter(t => t.dueDate === iso(0)).length, '| tomorrow', due.filter(t => t.dueDate === iso(1)).length, '| later', due.filter(t => t.dueDate > iso(1)).length);
  const prio = s.tasks.filter(t => typeof t.prioRank === 'number' && !t.completed).sort((a, b) => a.prioRank - b.prioRank).map(t => t.title.slice(0, 18) + (t.sample ? '*' : ''));
  console.log('  priority order (* = sample):', prio.join(' > '));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/s-2.png') + '' });
  // Focus view with the sample
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time')); await p.waitForTimeout(150);
  console.log('3 Focus lane:', await p.$$eval('#prio-lane .task-row', r => r.map(x => x.querySelector('.task-title-btn').textContent.slice(0, 18) + ' [' + x.querySelector('.prio-badge').textContent.replace('★ ','') + ']').join(' / ')), '| hidden note:', await p.textContent('#hidden-done-note').catch(() => '-'));
  console.log('  time groups:', await p.$$eval('#task-output > .group-section .group-header', h => h.map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ')));
  await p.tap('#mode-plan');
  // 4. can't load twice
  await open(); console.log('4 reopen: button', await p.textContent('#btn-load-sample'), 'disabled', await p.$eval('#btn-load-sample', e => e.disabled), '|', await p.textContent('#sample-loaded-text'));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/s-3.png') + '' });
  // 5. remove keeps own tasks, undo
  await p.tap('#btn-remove-sample'); await p.waitForTimeout(200); s = await S();
  console.log('5 removed -> total', s.tasks.length, '| any sample left:', s.tasks.some(t => t.sample), '| toast:', await p.textContent('#toast'));
  await p.tap('.toast-undo'); await p.waitForTimeout(200); console.log('  undo -> total', (await S()).tasks.length);
  // 6. empty list link + Time group deleted
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks = []; s.tagGroups = s.tagGroups.filter(g => g.name !== 'Time'); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  // empty tasks + valid tagGroups: loadState reseeds only when tasks are empty? check what shows
  const empty = await p.$('#btn-empty-sample');
  console.log('6 empty list shows link:', !!empty, '| tasks after reload:', (await S()).tasks.length);
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
