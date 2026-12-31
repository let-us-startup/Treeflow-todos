// + Add Task is on every tab and page, the Team tab too; a task made there shows in a box, and closing it leads back to the Team tab.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B), today = await A.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await local(A, `const n = Date.now(); st.tasks.push({ id: 'F', title: 'Features', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '' }, { id: 'O', title: 'Opened one', parentId: null, completed: false, tagIds: [], createdAt: n + 1, dueDate: a.today, assigneeUid: a.ub, estimateMin: 30 });`, { ub, today });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  // visible, inside the screen, and nothing lies over it
  const free = (p) => p.evaluate(() => { const b = document.getElementById('fab-add-task'), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.width > 0 && r.bottom <= innerHeight && r.right <= innerWidth && b.contains(t); });
  for (const [p, who] of [[A, 'owner'], [B, 'teammate']]) for (const m of ['plan', 'execute', 'recent', 'team']) {
    await p.tap('#mode-' + m); await wait(300);
    ok(await free(p), `${who}: + Add Task on ${m}`);
  }
  await shot(A, 'add-on-team');
  // the end of the Team page can be scrolled clear of the button
  ok(await A.evaluate(() => { window.scrollTo(0, 1e6); const l = document.getElementById('team-page').getBoundingClientRect().bottom, f = document.getElementById('fab-add-task').getBoundingClientRect().top; window.scrollTo(0, 0); return l <= f; }), 'the button does not cover the end of the Team page');

  // An opened task is out of sight on the Team tab: the pinned start place counts, as on the main screen
  await A.evaluate(() => { const T = window.__tfTeam; return T.fb.updateDoc(T.teamRef, { 'settings.startPlace': 'F' }); }); await wait(400);
  await A.evaluate(() => window.TreeFlowApp.getState().focusedTaskId = 'O');
  await A.evaluate(() => window.TreeFlowApp.openWorkload()); await wait(300);
  ok(await free(A), 'also with a task opened before');
  await A.tap('#fab-add-task'); await wait(350);
  ok(await A.isVisible('#task-sheet.open'), 'the box opens over the Team tab');
  await A.fill('#task-title-input', 'Made on Team'); await A.tap('#btn-save-task'); await wait(600);
  const made = await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Made on Team'));
  ok(made && made.parentId === 'F', 'it goes to the pinned place, not into the task opened before: ' + JSON.stringify(made && made.parentId));
  ok(await A.isVisible('.tbx-frame') && await free(A), 'the new task shows in a box, + Add Task stays');
  await A.tap('.tbx-close'); await wait(400);
  ok(await A.isVisible('#team-page') && /active/.test(await A.getAttribute('#mode-team', 'class')) && await free(A), 'closing it leads back to the Team tab');
  // computer
  await A.setViewportSize({ width: 1280, height: 800 }); await wait(300);
  ok(await free(A), 'computer: there too'); await shot(A, 'add-on-team-desktop');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
