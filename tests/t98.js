// Priority lane: a small toggle in its header shows or hides the priority tasks that are done.
const { chromium, devices } = require('./with-priority');
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); const now = Date.now();
    s.tasks = [
      { id: 'a', title: 'Open one', prioRank: 1, completed: false, tagIds: [], parentId: null, createdAt: 1, updatedAt: 1 },
      { id: 'b', title: 'Open two', prioRank: 2, completed: false, tagIds: [], parentId: null, createdAt: 1, updatedAt: 1 },
      { id: 'c', title: 'Done old', prioRank: 3, completed: true, completedAt: now - 9000, tagIds: [], parentId: null, createdAt: 1, updatedAt: 1 },
      { id: 'd', title: 'Done new', prioRank: 4, completed: true, completedAt: now - 1000, tagIds: [], parentId: null, createdAt: 1, updatedAt: 1 },
      { id: 'e', title: 'Plain done', completed: true, completedAt: now, tagIds: [], parentId: null, createdAt: 1, updatedAt: 1 },
    ];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(200);
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(200);
  await p.tap('#views-bar .view-chip:has-text("By Time")'); await p.waitForTimeout(300);
  const laneTitles = () => p.$$eval('#prio-lane .task-title-btn', e => e.map(x => x.textContent.trim()));
  const row = async (id) => { await p.tap('.box-more'); const x = await p.isVisible(id) ? (await p.innerText(id)).replace(/\s+/g, ' ') : ''; await p.keyboard.press('Escape'); return x; }; // what a row in the box's ⋮ says
  ok(await p.isVisible('#prio-lane .prio-lane-head .box-more') && !(await p.isVisible('#prio-done-toggle')), 'only ⋮ in the Priority header');
  ok((await row('#prio-done-toggle')).includes('✓ 2'), 'shows how many are done: ' + (await row('#prio-done-toggle')).trim());
  ok(!(await laneTitles()).some(t => t.startsWith('Done')), 'done ones hidden at first');
  ok((await p.textContent('#prio-lane .count-pill')).trim() === '2', 'count stays the open ones');
  await p.tap('.box-more'); await p.tap('#prio-done-toggle'); await p.waitForTimeout(250);
  let t = await laneTitles();
  console.log('lane:', t.join(' | '));
  ok(/^Hide/.test(await row('#prio-done-toggle')), 'toggle is on');
  const done = await p.$$eval('#prio-lane .prio-done-list .task-title-btn', e => e.map(x => x.textContent.trim()));
  ok(JSON.stringify(done) === '["Done new","Done old"]', 'done ones listed below, newest first: ' + done.join(','));
  ok(!done.includes('Plain done'), 'non-priority done tasks stay out');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/prio-done.png') });
  // unticking a done one puts it back in the lane at its place
  await p.tap('#prio-lane .prio-done-list .task-node:has-text("Done old") .task-checkbox >> nth=0'); await p.waitForTimeout(300);
  await pickToggle(p);
  ok((await p.textContent('#prio-lane .count-pill')).trim() === '3', 'unticked one is back in the lane');
  await p.reload(); await p.waitForTimeout(300);
  ok(await p.isVisible('#prio-lane .prio-done-list'), 'setting kept after reload');
  await p.tap('.box-more'); await p.tap('#prio-done-toggle'); await p.waitForTimeout(250);
  ok(!(await p.$('#prio-lane .prio-done-list')), 'tap again hides them');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
