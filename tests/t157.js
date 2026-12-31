// Inside a task, show completed and Collapse all stay where they are on the list; the card keeps only its own buttons.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  for (const [name, opts] of [['phone', { ...devices['iPhone 13'] }], ['desktop', { viewport: { width: 1440, height: 900 } }]]) {
    const p = await (await b.newContext({ colorScheme: 'dark', ...opts })).newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0;
      const T = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1 }, x);
      s.tasks = [T('top'), T('mid', { parentId: 'top', estimateMin: 30 }), T('leaf', { parentId: 'mid' }), T('fin', { parentId: 'top', completed: true, completedAt: 5 })];
      s.views.forEach(v => { v.showTotal = true; }); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(250); await p.click('#mode-plan'); await p.waitForTimeout(200);
    const at = (q) => p.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)].join(); }, q);
    const before = [await at('#btn-list-more')];
    await p.click('.task-row[data-task-id="top"] .task-title-btn'); await p.waitForTimeout(350);
    if (name === 'phone') await p.screenshot({ path: path.resolve(__dirname, '../screenshots/in-task-toolbar.png') });
    ok([await at('#btn-list-more')].join() === before.join(), name + ': the same place as on the list ' + before.join(' / '));
    ok(await p.$$eval('.focused-root-actions > *', e => e.length) === 3 && await p.isVisible('#focused-root-edit-btn') && await p.isVisible('#focused-root-copy-btn') && await p.isVisible('.focused-root-actions .timer-start'), name + ': the card has just edit, copy and Start');
    ok(!(await p.isVisible('#task-count-pill')), name + ": the view's total is hidden");
    const seen = () => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent).map(x => x.dataset.taskId).sort().join());
    ok(await seen() === 'leaf,mid', name + ': its open subtasks'); await p.click('#btn-list-more'); await p.click('#btn-expand-collapse-all'); await p.waitForTimeout(150); ok(await seen() === 'mid', name + ': Collapse all works on them');
    await p.click('#btn-list-more'); await p.click('#btn-done-toggle'); await p.waitForTimeout(150); ok(/fin/.test(await seen()), name + ': so does show completed');
    await p.click('#btn-focus-back'); await p.waitForTimeout(200); ok(await p.isVisible('#list-more:has(#btn-done-toggle:not([hidden]):not([style*=none])) #btn-list-more') && await p.isVisible('#list-more:has(#btn-expand-collapse-all:not([hidden]):not([style*=none])) #btn-list-more'), name + ': still there going back');
  }
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
