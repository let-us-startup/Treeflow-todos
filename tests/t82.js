// Tapping the view you're on again goes back to its top level.
const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const S = () => p.evaluate(() => { const s = window.TreeFlowApp.getState(); return { view: s.activeViewId, focus: s.focusedTaskId }; });
  for (const mode of ['plan', 'execute']) {
    await p.tap('#mode-' + mode); await p.waitForTimeout(200);
    const view = (await S()).view;
    // open a task, then a subtask inside it
    await p.tap('#task-output .task-title-btn >> text=Launch TreeFlow v1 Release'); await p.waitForTimeout(250);
    await p.tap('#task-output .task-title-btn >> text=Verify backup JSON round-trip'); await p.waitForTimeout(250);
    ok((await S()).focus && (await S()).view === (mode === 'execute' ? 'view-tree' : view), `${mode}: two levels into a task` + (mode === 'execute' ? ' (on Tree)' : ''));
    await p.evaluate(() => window.scrollTo(0, 400));
    await p.tap('#mode-' + mode); await p.waitForTimeout(700);
    const s = await S();
    ok(!s.focus && s.view === view, `${mode}: tapping ${mode} again goes back to the top level of the same view`);
    ok(await p.evaluate(() => window.scrollY) < 5, `${mode}: and scrolls to the top`);
  }
  // switching views still just switches
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  await p.tap('#task-output .task-title-btn >> text=Launch TreeFlow v1 Release'); await p.waitForTimeout(250);
  await p.tap('#mode-recent'); await p.waitForTimeout(200);
  ok((await S()).view !== 'view-plan', 'tapping another view switches to it');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close(); if (fails) { console.log(fails + ' FAILED'); process.exit(1); } console.log('ALL PASSED');
})();
