// The completed-tasks button is always at the end of the list.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const note = () => p.textContent('#hidden-done-note');
  const rows = () => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent).map(x => x.querySelector('.task-title-btn').textContent.trim()));
  await p.tap('#mode-plan'); await p.waitForTimeout(150);
  // Settings that show completed tasks: the button offers to hide them
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showCompleted = true; s.hideDoneParents = false; s.allExpandedState = true; s.collapsedTaskIds = {}; window.TreeFlowApp.render(); });
  const doneTitles = await p.evaluate(() => window.TreeFlowApp.getState().tasks.filter(t => t.completed).map(t => t.title));
  ok(doneTitles.length > 0, 'sample has completed tasks: ' + doneTitles.length);
  ok(/^Hide \d+ completed task/.test(await note()), 'showing → "' + await note() + '"');
  await p.tap('#hidden-done-note'); await p.waitForTimeout(250);
  ok(/hidden · Show$/.test(await note()), 'after tap → "' + await note() + '"');
  ok(!(await rows()).some(t => doneTitles.includes(t)), 'completed tasks are gone from the list');
  ok(await p.evaluate(() => { const s = window.TreeFlowApp.getState(); return !s.showCompleted && s.hideDoneParents; }), 'screen settings switched to hiding');
  ok(!(await p.isChecked('#chk-show-completed')) && await p.isChecked('#chk-hide-done-parents'), 'drawer switches follow');
  await p.tap('#hidden-done-note'); await p.waitForTimeout(250);
  ok(/^Hide /.test(await note()) && (await rows()).some(t => doneTitles.includes(t)), 'Show brings them back → "' + await note() + '"');
  // Only "Show completed" off (parents rule off): still offers Show
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showCompleted = false; s.hideDoneParents = false; s.showHiddenParents = false; window.TreeFlowApp.render(); });
  ok(/hidden · Show$/.test(await note()), 'Show completed off → "' + await note() + '"');
  await p.tap('#hidden-done-note'); await p.waitForTimeout(250);
  ok((await rows()).some(t => doneTitles.includes(t)), 'and Show reveals them');
  // No completed tasks at all
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.forEach(t => t.completed = false); window.TreeFlowApp.render(); });
  ok(/No completed tasks/.test(await note()) && await p.isDisabled('#hidden-done-note'), 'none → "' + await note() + '" (greyed)');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close(); if (fails) { console.log(fails + ' FAILED'); process.exit(1); } console.log('ALL PASSED');
})();
