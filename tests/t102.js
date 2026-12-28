// Plan, top level: the new-task sheet starts in the task you last opened; recently opened tasks top the picker.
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
    s.tasks = [T('w', 'Website'), T('wp', 'Payments', { parentId: 'w' }), T('m', 'Mobile'), T('old', 'Old done', { completed: true })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(200);
  const where = () => p.textContent('#loc-trigger-text').then(t => t.replace(/^.*›/, '').trim());
  const closeSheet = async () => { await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(250); };
  const open = async (title) => { await p.tap(`#task-output .task-node:has-text("${title}") .task-title-btn >> nth=0`); await p.waitForTimeout(300); };
  const back = async () => { await p.tap('#btn-focus-back'); await p.waitForTimeout(300); };
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await where() === 'Top level', 'nothing opened yet: Top level');
  await closeSheet();
  await open('Website'); await open('Payments'); await back(); await back();
  ok(await p.evaluate(() => !window.TreeFlowApp.getState().focusedTaskId), 'back at the top');
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await where() === 'Payments', 'starts in the last opened task: ' + await where());
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  const rows = await p.$$eval('#loc-dd-list .loc-opt', e => e.map(x => (x.classList.contains('recent') ? 'R:' : '') + (x.querySelector('.loc-opt-name').title || x.querySelector('.loc-opt-name').textContent).trim()));
  console.log('picker:', rows.join(' | '));
  ok(rows[0] === 'R:Website › Payments' && rows[1] === 'R:Website', 'recently opened on top, newest first');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/loc-recent.png') });
  await closeSheet();
  await open('Mobile'); await back();
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await where() === 'Mobile', 'follows the latest opened: ' + await where());
  await p.fill('#task-title-input', 'Release'); await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Release').parentId) === 'm', 'saved inside Mobile');
  await p.evaluate(() => { const e = document.getElementById('time-snackbar'); e && e.classList.remove('show'); });
  // adding into a task (without opening it) also counts
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.locator('#loc-dd-list .loc-opt:not(.recent) .loc-opt-name', { hasText: 'Website' }).first().tap(); await p.waitForTimeout(150);
  ok(await where() === 'Website', 'picked Website');
  await p.fill('#task-title-input', 'Logo'); await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  await p.evaluate(() => { const e = document.getElementById('time-snackbar'); e && e.classList.remove('show'); });
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await where() === 'Website', 'last added to wins: ' + await where());
  await closeSheet();
  // a done one is skipped (with nothing chosen in the sheet before; t147 covers that)
  await p.evaluate(() => localStorage.removeItem('treeflow_last_picks'));
  await p.evaluate(() => localStorage.setItem('treeflow_recent_places', JSON.stringify(['old', 'm'])));
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await where() === 'Mobile', 'done tasks are skipped: ' + await where());
  await closeSheet();
  // Execute works the same as Plan
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(250);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await where() === 'Mobile', 'Execute: same as Plan: ' + await where());
  await closeSheet();
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
