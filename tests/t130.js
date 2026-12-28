// Status groups: Active and Done. A task in a Done status (In review by default) is finished work: hidden
// with completed tasks, no time left, counted as done. It isn't ticked, and Status filter / group still show it.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const set = async (fn) => { await p.evaluate(`(() => { const s = window.TreeFlowApp.getState(); (${fn})(s); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); })()`); await p.reload(); await p.waitForTimeout(250); };
  await set(`(s) => {
    const d = new Date(), pad = n => String(n).padStart(2, '0'), today = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('a', 'Alpha', { dueDate: today, estimateMin: 60 }), T('b', 'Beta', { dueDate: today, estimateMin: 30, prioRank: 1 }),
      T('p', 'Parent'), T('p1', 'Kid one', { parentId: 'p', estimateMin: 60 }), T('p2', 'Kid two', { parentId: 'p', estimateMin: 120 }),
      T('r', 'Repeats', { dueDate: today, repeatDays: [0, 1, 2, 3, 4, 5, 6] }),
      T('q', 'Reviewed parent', { dueDate: today }), T('q1', 'Open kid', { parentId: 'q', dueDate: today, estimateMin: 15 })];
  }`);
  const task = (id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id), id);
  const ids = () => p.$$eval('#task-output .task-row', e => [...new Set(e.filter(x => x.offsetParent).map(x => x.dataset.taskId))].sort().join());
  const status = async (id, name) => {
    await p.locator(`#task-output .task-row[data-task-id="${id}"] .task-checkbox`).first().tap(); await p.waitForTimeout(150);
    await p.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await p.waitForTimeout(250);
  };
  const execute = async () => { await p.tap('#mode-execute'); await p.waitForTimeout(150); await p.locator('#views-bar .view-chip', { hasText: 'Timeline' }).first().tap(); await p.waitForTimeout(250); };
  await execute();
  const todayHead = () => p.$$eval('#task-output .group-header', e => (e.map(x => x.textContent.replace(/\s+/g, ' ')).find(t => /Today/.test(t)) || ''));
  ok(/1h 45m/.test(await todayHead()), 'Today before: 1h 45m left: ' + await todayHead());
  ok(/a,b/.test(await ids()), 'Alpha and Beta in the list');

  // Into In review: leaves Today and Priority, its time goes, it isn't ticked
  await status('a', 'In review');
  ok(/In review · counts as done/.test(await p.textContent('#toast')), 'toast says so');
  const a = await task('a');
  ok(a.status === 'review' && !a.completed && a.statusDoneAt && Date.now() - a.statusDoneAt._ < 5000, 'status saved with its day; not ticked');
  ok(!(await ids()).split(',').includes('a') && /45m/.test(await todayHead()) && !/1h/.test(await todayHead()), 'gone from Today, 45m left: ' + await todayHead());
  await status('b', 'In review');
  ok(!(await p.$('#prio-lane .task-row[data-task-id="b"] .prio-badge')) && !/45m/.test(await todayHead()), 'leaves Priority too: ' + await todayHead());
  ok(/completed task/.test(await p.textContent('#hidden-done-note')), 'counted at the end: ' + await p.textContent('#hidden-done-note'));
  // Undo puts it back
  await p.tap('#toast .toast-undo'); await p.waitForTimeout(250);
  ok(!(await task('b')).status && !((await task('b')).statusDoneAt), 'Undo: Open again');

  // A reviewed parent leaves the lists; its open subtask stays with its time
  await status('q', 'In review'); ok(await p.isVisible('#subs-backdrop.open') && !(await task('q')).status, 'asked about its open subtask first'); await p.tap('#subs-backdrop [aria-label="Close"]');
  await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'q'); t.status = 'review'; t.statusDoneAt = { _: Date.now() }; window.TreeFlowApp.render(); }); await p.waitForTimeout(200); // one from before
  ok(!(await ids()).split(',').includes('q') && (await ids()).split(',').includes('q1') && /45m/.test(await todayHead()), 'parent hidden, open subtask still listed: ' + await ids());
  // Repeating: no new round until Closed
  const due = (await task('r')).dueDate;
  await status('r', 'In review');
  ok((await task('r')).dueDate === due && !((await task('r')).doneLog || []).length, 'repeating: In review keeps this round');

  // Parent totals and progress
  await p.tap('#mode-plan'); await p.waitForTimeout(250);
  ok(/3h/.test(await p.textContent('.task-row[data-task-id="p"]')), 'Parent: 3h before');
  await status('p1', 'In review');
  ok(/2h left of 3h/.test(await p.textContent('.task-row[data-task-id="p"]')), 'Parent: 2h left of 3h');
  await p.tap('.task-row[data-task-id="p"] .task-title-btn'); await p.waitForTimeout(250);
  ok(/1 pending · 2h left · Total 3h/.test(await p.evaluate(() => document.body.innerText)), 'opened parent: 1 pending');
  await p.tap('#mode-plan'); await p.waitForTimeout(250);

  // Looking for what's in review: filter and Group by Status show it although completed are hidden
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#drawer-status-pills .status-pill[data-status="review"]'); await p.waitForTimeout(200);
  let l = (await ids()).split(',');
  ok(['a', 'p1', 'q', 'r'].every(x => l.includes(x)) && !l.includes('b'), 'Status filter shows them: ' + l);
  await p.tap('#drawer-status-pills .status-pill[data-status="review"]'); await p.waitForTimeout(150);
  await p.selectOption('#group-by-primary', 'status'); await p.waitForTimeout(250);
  const g = await p.$$eval('#task-output .group-header', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(g.some(x => /In review/.test(x) && /4/.test(x)), 'Group by Status has In review (4): ' + g.join(' | '));
  await p.selectOption('#group-by-primary', 'none'); await p.waitForTimeout(200);
  await p.tap('#btn-x-drawer'); await p.waitForTimeout(200);

  // Closed keeps the day it entered Done; back to Open forgets it
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showCompleted = true; s.hideDoneParents = false; window.TreeFlowApp.getState().tasks.find(t => t.id === 'a').statusDoneAt = { _: 1000 }; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(250);
  await status('a', 'Closed');
  ok((await task('a')).completed && (await task('a')).statusDoneAt._ === 1000, 'Closed: ticked, first day kept');
  await status('a', 'Open');
  ok(!(await task('a')).completed && !(await task('a')).statusDoneAt, 'Open: day cleared');

  // Editor: two groups; the arrows move a status across the line
  await p.locator('.task-row[data-task-id="a"] .task-checkbox').first().tap(); await p.waitForTimeout(150);
  ok(/Counts as done/.test(await p.textContent('#pick-backdrop .pick-item:has-text("In review")')), 'picker says In review counts as done');
  await p.tap('#pick-backdrop .pick-link'); await p.waitForTimeout(250);
  const layout = () => p.$$eval('.status-editor > .st-group, .status-editor > .st-row', e => e.map(x => x.classList.contains('st-group') ? x.firstChild.textContent.trim().toUpperCase() : x.querySelector('.st-name').value).join('|'));
  ok(await layout() === 'ACTIVE|Open|Planning|To be discussed|LATER|Later|DONE|In review|Closed', 'editor: ' + await layout());
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/status-editor-groups.png') });
  const move = async (id, way, n) => { for (let i = 0; i < n; i++) { await p.tap(`.st-row[data-id="${id}"] [data-act="${way}"]`); await p.waitForTimeout(150); } };
  await move('discuss', 'down', 3); // into Later, past Later, into Done
  ok(await layout() === 'ACTIVE|Open|Planning|LATER|Later|DONE|To be discussed|In review|Closed', '↓ over the line: ' + await layout());
  await move('discuss', 'up', 3);
  await move('review', 'up', 3);
  ok(await layout() === 'ACTIVE|Open|Planning|To be discussed|In review|LATER|Later|DONE|Closed', '↑ over the line: ' + await layout());
  await p.tap('.st-add'); await p.waitForTimeout(150);
  ok(/In review\|New status\|LATER\|Later\|DONE\|Closed$/.test(await layout()), 'a new status starts in Active: ' + await layout());
  await p.tap('#pick-backdrop .pick-link'); await p.waitForTimeout(200);
  ok(/3h/.test(await p.textContent('.task-row[data-task-id="p"]')) && !/2h left/.test(await p.textContent('.task-row[data-task-id="p"]')), 'In review now Active: its time is back');
  await p.reload(); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().statusList.find(s => s.id === 'review').done) === false, 'group kept after a reload');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
