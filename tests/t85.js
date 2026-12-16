// Repeating tasks: pick weekdays in the sheet; ticking one off moves it to its next day.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); // a Wednesday
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const get = (title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Gym');
  await p.tap('#sheet-repeat-chip'); await p.waitForTimeout(100);
  for (const d of ['1', '3', '5']) await p.tap(`.repeat-day[data-day="${d}"]`);
  ok((await p.textContent('#sheet-repeat-chip')).includes('Mon, Wed, Fri'), 'chip reads Mon, Wed, Fri');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/repeat-sheet.png') });
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  await p.evaluate(() => document.getElementById('time-snackbar').classList.remove('show'));
  let t = await get('Gym');
  ok(JSON.stringify(t.repeatDays) === '[1,3,5]', 'saved days ' + JSON.stringify(t.repeatDays));
  ok(t.dueDate === '2026-12-16', 'first due today (Wed): ' + t.dueDate);
  const row = p.locator('.task-node', { hasText: 'Gym' }).first();
  ok((await row.textContent()).includes('↻ Mon, Wed, Fri'), 'row shows the repeat badge');
  // a subtask, done
  await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.tasks.push({ id: 'sub1', title: 'Stretch', parentId: id, completed: true, tagIds: [], createdAt: 1, updatedAt: 1 }); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }, t.id);
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('.task-node:has-text("Gym") .task-checkbox >> nth=0'); await p.waitForTimeout(300);
  t = await get('Gym');
  ok(!(await get('Stretch')).completed, 'its subtasks open again');
  ok(!t.completed && t.dueDate === '2026-12-18', 'ticked off: still open, next due Fri ' + t.dueDate);
  ok((await p.textContent('#toast')).includes('next'), 'toast: ' + (await p.textContent('#toast')).trim());
  await p.tap('#toast button'); await p.waitForTimeout(200);
  t = await get('Gym');
  ok(t.dueDate === '2026-12-16' && !t.repeatCount && (await get('Stretch')).completed, 'Undo puts it back');
  await p.tap('.task-node:has-text("Gym") \.task-checkbox >> nth=0'); await p.waitForTimeout(300);
  await p.tap('.task-node:has-text("Gym") \.task-checkbox >> nth=0'); await p.waitForTimeout(300);
  t = await get('Gym');
  ok(t.dueDate === '2026-12-21' && t.repeatCount === 2, 'twice: Fri then Mon ' + t.dueDate);
  // Edit: Weekends preset, then stop repeating
  const edit = async () => { await p.tap('.task-node:has-text("Gym") [title="Edit task"]'); await p.waitForTimeout(300); };
  await edit();
  ok(await p.isVisible('#sheet-repeat-chip'), 'edit sheet has the repeat chip');
  await p.tap('#sheet-repeat-chip'); await p.tap('.tag-pill:has-text("Weekends")');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok(JSON.stringify((await get('Gym')).repeatDays) === '[6,0]', 'Weekends saved');
  await edit();
  await p.tap('#sheet-repeat-chip .chip-x'); await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  t = await get('Gym');
  ok(!t.repeatDays, 'stop repeating');
  await p.tap('.task-node:has-text("Gym") \.task-checkbox >> nth=0'); await p.waitForTimeout(300);
  ok((await get('Gym')).completed, 'then ticking it off just completes it');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
