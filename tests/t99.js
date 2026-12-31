// A show/hide-completed switch sits at the top of every list (and on an opened task's card).
const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); const now = Date.now();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [
      T('p', 'Project'), T('p1', 'Step one', { parentId: 'p' }), T('p2', 'Step two', { parentId: 'p', completed: true, completedAt: now }),
      T('a', 'Open star', { prioRank: 1 }), T('d', 'Done star', { prioRank: 2, completed: true, completedAt: now }),
      T('o', 'Old done', { completed: true, completedAt: now - 5000 }),
    ];
    s.showCompleted = false; s.hideDoneParents = true; s.prioShowDone = false;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const titles = () => p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()));
  const btn = '#btn-done-toggle';
  // Execute › By Time (has the Priority group)
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(200);
  await p.tap('#views-bar .view-chip:has-text("By Time")'); await p.waitForTimeout(300);
  ok(await p.isVisible(`#list-more:has(${btn}:not([hidden]):not([style*=none])) #btn-list-more`), 'switch in the top bar');
  const box = await p.locator('#btn-list-more').boundingBox();
  ok(box.y < 400, 'near the top, no scrolling: y=' + Math.round(box.y));
  ok(await p.$eval(btn, e => /^Show/.test(e.textContent.trim())), 'off while completed are hidden');
  let t = await titles(); console.log('hidden:', t.join(' | '));
  ok(!t.includes('Old done') && !t.includes('Done star'), 'completed hidden');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/done-toggle-top.png') });
  await p.tap('#btn-list-more'); await p.tap(btn); await p.waitForTimeout(300);
  t = await titles(); console.log('shown:', t.join(' | '));
  ok(t.includes('Old done'), 'one tap shows completed tasks');
  ok(await p.isVisible('#prio-lane .prio-done-list'), 'Priority group shows its done ones too');
  ok(await p.$eval(btn, e => /^Hide/.test(e.textContent.trim())), 'switch on');
  await p.tap('#btn-list-more'); await p.tap(btn); await p.waitForTimeout(300);
  t = await titles();
  ok(!t.includes('Old done') && !(await p.$('#prio-lane .prio-done-list')), 'tap again hides everything');
  // Plan view
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(300);
  ok(await p.isVisible(`#list-more:has(${btn}:not([hidden]):not([style*=none])) #btn-list-more`), 'switch in Plan too');
  await p.tap('#btn-list-more'); await p.tap(btn); await p.waitForTimeout(300);
  ok((await titles()).includes('Old done'), 'Plan: shows completed');
  await p.tap('#btn-list-more'); await p.tap(btn); await p.waitForTimeout(300);
  ok(!(await titles()).includes('Old done'), 'Plan: hides completed');
  // Opened task: on the card
  await p.tap('.task-node:has-text("Project") .task-title-btn >> nth=0'); await p.waitForTimeout(300);
  ok(await p.isVisible('#list-more:has(#btn-done-toggle:not([hidden]):not([style*=none])) #btn-list-more'), 'above the opened task card');
  ok(!(await titles()).includes('Step two'), 'done subtask hidden');
  await p.tap('#btn-list-more'); await p.tap(btn); await p.waitForTimeout(300);
  ok((await titles()).includes('Step two'), 'card switch shows done subtasks');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/done-toggle-card.png') });
  await p.tap('#btn-focus-back'); await p.waitForTimeout(300);
  ok(await p.$eval(btn, e => e.closest('.context-toolbar') !== null), 'back in the top bar after leaving');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
