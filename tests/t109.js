// Plan hides completed tasks at every level by default; each parent card has a 👁 ✓N icon to show its done subtasks.
const { chromium, devices } = require('playwright');
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('w', 'Website Redesign', { createdAt: 1 }),
      T('w1', 'Fix checkout bug', { parentId: 'w', createdAt: 2 }), T('w2', 'Set up Stripe keys', { parentId: 'w', completed: true, completedAt: 5, createdAt: 3 }),
      T('w3', 'Update pricing page', { parentId: 'w', createdAt: 4 }), T('w4', 'Write refund policy', { parentId: 'w', completed: true, completedAt: 6, createdAt: 5 }),
      T('w3a', 'Draft copy', { parentId: 'w3', completed: true, completedAt: 7, createdAt: 6 }), T('w3b', 'Review copy', { parentId: 'w3', createdAt: 7 }),
      T('m', 'Mobile App', { createdAt: 10 }), T('m1', 'Old release', { parentId: 'm', completed: true, completedAt: 8, createdAt: 11 }),
      T('d', 'Old project', { completed: true, completedAt: 9, createdAt: 20 })];
    s.collapsedTaskIds = {};
    // existing user from before: Plan showed completed
    s.views.find(v => v.id === 'view-all').showCompleted = true; s.showCompleted = true; delete s.planHideDoneV1;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(250);
  const titles = () => p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()));
  let t = await titles(); console.log('plan:', t.join(' | '));
  ok(!t.includes('Set up Stripe keys') && !t.includes('Write refund policy') && !t.includes('Draft copy') && !t.includes('Old release') && !t.includes('Old project'), 'completed hidden at every level by default');
  ok(t.includes('Fix checkout bug') && t.includes('Review copy') && t.includes('Mobile App'), 'open tasks stay');
  const icon = (title) => `#task-output .task-node:has(> .swipe-wrap .task-title-btn:text-is("${title}")) .kid-done-toggle >> nth=0`;
  ok((await p.textContent(icon('Website Redesign'))).includes('✓ 2'), 'Website card: ✓ 2');
  ok((await p.textContent(icon('Update pricing page'))).includes('✓ 1'), 'nested parent card: ✓ 1');
  ok((await p.textContent(icon('Mobile App'))).includes('✓ 1'), 'parent with all subtasks done still shows its icon');
  ok(!(await p.$('#task-output .task-node:has(> .swipe-wrap .task-title-btn:text-is("Fix checkout bug")) .kid-done-toggle')), 'no icon on a task without done subtasks');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/kid-done-off.png') });
  await p.tap(icon('Website Redesign')); await p.waitForTimeout(300);
  t = await titles(); console.log('after tap:', t.join(' | '));
  ok(t.includes('Set up Stripe keys') && t.includes('Write refund policy'), 'tap shows that parent\'s done subtasks');
  ok(!t.includes('Draft copy') && !t.includes('Old release') && !t.includes('Old project'), 'others stay hidden');
  ok(await p.$eval(icon('Website Redesign'), e => e.classList.contains('on')), 'icon turns on');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/kid-done-on.png') });
  await p.reload(); await p.waitForTimeout(300);
  ok((await titles()).includes('Set up Stripe keys'), 'remembered after reload');
  await p.tap(icon('Website Redesign')); await p.waitForTimeout(300);
  ok(!(await titles()).includes('Set up Stripe keys'), 'tap again hides them');
  // global switch shows all; icons go green; hiding again clears per-parent reveals
  await p.tap(icon('Mobile App')); await p.waitForTimeout(250);
  await p.tap('#btn-list-more'); await p.tap('#btn-done-toggle'); await p.waitForTimeout(300);
  t = await titles();
  ok(t.includes('Old project') && t.includes('Draft copy'), 'top switch shows everything');
  ok(await p.$eval(icon('Website Redesign'), e => e.classList.contains('on')), 'every parent icon green');
  await p.tap(icon('Website Redesign')); await p.waitForTimeout(200);
  ok((await p.textContent('#toast')).includes('use 👁 at the top'), 'tapping a parent while all are shown explains');
  await p.tap('#btn-list-more'); await p.tap('#btn-done-toggle'); await p.waitForTimeout(300);
  t = await titles();
  ok(!t.includes('Old release') && !t.includes('Old project') && !t.includes('Set up Stripe keys'), 'top switch hides everything again (incl. Mobile App\'s)');
  // ticking a subtask hides it and bumps the count
  await p.tap('#task-output .task-node:has(> .swipe-wrap .task-title-btn:text-is("Fix checkout bug")) .task-checkbox >> nth=0'); await p.waitForTimeout(400);
  await pickToggle(p);
  await p.evaluate(() => { const e = document.getElementById('time-snackbar'); e && e.classList.remove('show'); });
  await p.waitForTimeout(1500);
  t = await titles();
  ok((await p.textContent(icon('Website Redesign'))).includes('✓ 3'), 'count goes up after ticking: ' + (await p.textContent(icon('Website Redesign'))).trim());
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
