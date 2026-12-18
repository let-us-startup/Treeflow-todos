// A repeating task done today hides with the other completed tasks, and comes back with "Show".
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); const now = Date.now();
    s.tasks = [
      { id: 'g', title: 'Gym', repeatDays: [0,1,2,3,4,5,6], dueDate: '2026-12-17', doneLog: [{ at: now - 1000, spentMs: 0, prevDue: '2026-12-16' }], repeatCount: 1, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 },
      { id: 'y', title: 'Yoga', repeatDays: [0,1,2,3,4,5,6], dueDate: '2026-12-16', completed: false, tagIds: [], createdAt: 1, updatedAt: 1 },
      { id: 'r', title: 'Read', completed: false, tagIds: [], createdAt: 1, updatedAt: 1 },
      { id: 'o', title: 'Old', completed: true, tagIds: [], createdAt: 1, updatedAt: 1 },
    ];
    s.showCompleted = true; s.hideDoneParents = false; s.planHideDoneV1 = true;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const titles = () => p.$$eval('.task-node .task-title-btn', e => e.map(x => x.textContent.trim()));
  ok((await titles()).includes('Gym'), 'shown while completed tasks are shown');
  await p.evaluate(() => { const c = document.getElementById('chk-show-completed'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.waitForTimeout(300);
  let t = await titles();
  console.log('hidden view:', t.join(', '));
  ok(!t.includes('Gym') && !t.includes('Old'), 'done-today repeating task hides like a completed one');
  ok(t.includes('Yoga') && t.includes('Read'), 'open tasks (incl. a repeating one not done today) stay');
  const note = (await p.textContent('#hidden-done-note')).trim();
  ok(note.includes('2 completed tasks hidden'), 'note counts it: ' + note);
  await p.tap('#hidden-done-note'); await p.waitForTimeout(300);
  ok((await titles()).includes('Gym'), 'Show brings it back');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
