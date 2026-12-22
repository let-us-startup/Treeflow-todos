// "≈ N similar" beside In: while typing a new task, existing tasks that look like it; Open or Add inside.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('w', 'Website'), T('a', 'Auth', { parentId: 'w' }), T('f', 'Fix login bug', { parentId: 'a', updatedAt: 5 }),
      T('s', 'Login fails on Safari', { completed: true, completedAt: 1 }), T('m', 'Buy milk'), T('d', 'Login page design', { isFolder: true })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const chip = async () => (await p.isVisible('#sim-chip')) ? (await p.textContent('#sim-chip')).trim() : '(hidden)';
  const type = async (t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(300); };
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await chip() === '(hidden)', 'empty title: no chip');
  await type('Buy groceries tomorrow');
  ok(await chip() === '(hidden)', 'nothing similar: no chip');
  await type('fix the log in bug');
  ok(/≈ 1 similar/.test(await chip()), '"fix the log in bug" ~ "Fix login bug": ' + await chip());
  await type('logins');
  ok(/≈ 2 similar/.test(await chip()), '"logins" finds both login tasks (folders skipped): ' + await chip());
  await p.tap('#sim-chip'); await p.waitForTimeout(200);
  const names = await p.$$eval('#pick-backdrop .pick-item .pick-name', els => els.map(e => e.textContent));
  ok(names[0] === 'Fix login bug' && /Safari ✓/.test(names[1]), 'open first, done marked ✓: ' + names.join(' | '));
  ok(/Website › Auth/.test(await p.textContent('#pick-backdrop .pick-item >> nth=0')), 'shows where it lives');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/similar-list.png') });
  // Add inside
  await p.tap('#pick-backdrop .pick-item >> nth=0'); await p.waitForTimeout(200);
  await p.tap('#pick-backdrop .pick-item:has-text("Add inside")'); await p.waitForTimeout(250);
  ok((await p.textContent('#loc-trigger-text')).trim() === 'Fix login bug', 'Add inside: In = Fix login bug');
  ok(await p.inputValue('#task-title-input') === 'logins', 'title kept');
  ok(/≈ 1 similar/.test(await chip()), 'the task it goes into no longer counts: ' + await chip());
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/similar-chip.png') });
  // Open: goes to the existing task, the typed one is dropped
  const n0 = await p.evaluate(() => window.TreeFlowApp.getState().tasks.length);
  await p.tap('#sim-chip'); await p.waitForTimeout(200);
  await p.tap('#pick-backdrop .pick-item:has-text("Safari")'); await p.waitForTimeout(200);
  await p.tap('#pick-backdrop .pick-item:has-text("Open")'); await p.waitForTimeout(300);
  ok(await p.inputValue('#task-title-input') === 'Login fails on Safari' && (await p.textContent('#btn-save-task')).trim() === 'Save', 'Open: edit sheet of the existing task');
  ok(await chip() === '(hidden)', 'edit sheet: no similar chip');
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.length) === n0, 'nothing new created');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  // Saving is never blocked
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await type('Fix login bug');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.filter(t => t.title === 'Fix login bug').length) === 2, 'can still create it');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
