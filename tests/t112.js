// Priority lane sort: Manual (default), Due, Estimate short/long, Start, Recently changed.
const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); const now = Date.now();
    const T = (id, title, rank, extra) => Object.assign({ id, title, prioRank: rank, completed: false, tagIds: [], parentId: null, createdAt: 1, updatedAt: 1 }, extra);
    s.tasks = [
      T('a', 'Alpha', 1, { dueDate: '2020-05-10', estimateMin: 60, startDate: '2020-05-03', updatedAt: now - 5000 }),
      T('b', 'Bravo', 2, { dueDate: '2020-05-01', estimateMin: 15, updatedAt: now - 1000 }),
      T('c', 'Charlie', 3, { estimateMin: 120, startDate: '2020-05-01', updatedAt: now - 9000 }),
      T('d', 'Delta', 4, { dueDate: '2020-05-05', updatedAt: now - 3000 }),
    ];
    s.prioShowAll = true;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(200);
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(200);
  await p.tap('#views-bar .view-chip:has-text("By Time")'); await p.waitForTimeout(300);
  if (await p.isVisible('#prio-lane .prio-more')) { await p.tap('#prio-lane .prio-more'); await p.waitForTimeout(250); }
  const lane = () => p.$$eval('#prio-lane > .task-list:not(.prio-done-list) .task-title-btn', e => e.map(x => x.textContent.trim()).join(','));
  const doNow = () => p.$eval('#prio-lane .prio-badge.top', e => e.closest('.task-node').querySelector('.task-title-btn').textContent.trim());
  const row = async (id) => { await p.tap('.box-more'); const x = await p.isVisible(id) ? (await p.innerText(id)).replace(/\s+/g, ' ') : ''; await p.keyboard.press('Escape'); return x; }; // what a row in the box's ⋮ says
  ok((await row('#prio-sort-btn')).includes('Manual'), 'sort button shows Manual');
  ok(await lane() === 'Alpha,Bravo,Charlie,Delta', 'manual order: ' + await lane());
  ok(await p.$('#prio-lane .prio-hint'), 'hold hint there in Manual');
  await p.locator('#prio-lane').screenshot({ path: require('path').resolve(__dirname, '../screenshots/prio-sort-manual.png') });
  const pick = async (name, sub) => {
    await p.tap('.box-more'); await p.tap('#prio-sort-btn'); await p.waitForTimeout(200);
    await p.tap(`#pick-backdrop .pick-item:has-text("${name}")${sub ? `:has-text("${sub}")` : ''}`); await p.waitForTimeout(250);
  };
  await pick('Due date'); ok(await lane() === 'Bravo,Delta,Alpha,Charlie', 'due soonest, none last: ' + await lane());
  ok((await row('#prio-sort-btn')).includes('Due'), 'button says Due');
  ok(await p.innerText('#prio-lane .prio-hint') === 'Sorted: Due', 'the header says how it is sorted, not to hold');
  ok(await doNow() === 'Alpha', 'Do now stays on #1: ' + await doNow());
  await pick('Estimate', 'Shortest'); ok(await lane() === 'Bravo,Alpha,Charlie,Delta', 'shortest first: ' + await lane());
  await pick('Estimate', 'Longest'); ok(await lane() === 'Charlie,Alpha,Bravo,Delta', 'longest first: ' + await lane());
  await pick('Start date'); ok(await lane() === 'Charlie,Alpha,Bravo,Delta', 'start soonest: ' + await lane());
  await pick('Recently changed'); ok(await lane() === 'Bravo,Delta,Alpha,Charlie', 'recent first: ' + await lane());
  // hold doesn't reorder; shows a toast and doesn't open the task
  const ranks = () => p.evaluate(() => window.TreeFlowApp.getState().tasks.map(t => t.prioRank).join(','));
  const r0 = await ranks();
  const box = await p.locator('#prio-lane .task-row >> nth=0 >> .task-content').boundingBox();
  await p.mouse.move(box.x + 20, box.y + 10); await p.mouse.down(); await p.waitForTimeout(550);
  await p.mouse.move(box.x + 20, box.y + 200, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250);
  ok((await p.textContent('#toast')).includes('Switch to Manual to reorder'), 'toast on hold');
  ok(await ranks() === r0, 'order unchanged');
  ok(!(await p.$eval('#focus-bar', e => e.classList.contains('active'))), 'did not open the task');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/prio-sort.png') });
  // remembered after reload and in other Execute views
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#views-bar .view-chip:has-text("Timeline")').catch(() => {}); await p.waitForTimeout(300);
  ok((await row('#prio-sort-btn')).includes('Recent'), 'remembered: ' + (await row('#prio-sort-btn')).trim());
  await pick('Manual');
  if (await p.isVisible('#prio-lane .prio-more')) { await p.tap('#prio-lane .prio-more'); await p.waitForTimeout(250); }
  ok(await lane() === 'Alpha,Bravo,Charlie,Delta', 'back to manual: ' + await lane());
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
