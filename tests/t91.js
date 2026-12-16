// Recent shows tasks flat (newest change first), with the path above subtasks; old saved states switch over once.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  // touch a nested subtask so it's the most recent
  const sub = await p.evaluate(() => { const st = window.TreeFlowApp.getState(); const t = st.tasks.find(x => x.parentId && !x.completed); t.updatedAt = Date.now() + 1000; localStorage.setItem('treeflow_state_v1', JSON.stringify(st)); return t.title; });
  await p.reload(); await p.waitForTimeout(200);
  await p.tap('#mode-recent'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().flatView === true), 'Recent is flat');
  const first = p.locator('#task-output .task-row').first();
  ok((await first.locator('.task-title-btn').textContent()).trim() === sub, 'most recently changed subtask is first: ' + sub);
  ok(await first.locator('.row-path').count() === 1, 'it shows its path above the title');
  ok(await p.locator('#task-output .expand-btn:not(.invisible)').count() === 0, 'no nesting in the list');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/recent-flat.png') });
  // an old saved state (Recent not flat, open on Recent) switches once
  await p.evaluate(() => { const st = window.TreeFlowApp.getState(); st.views.find(v => v.id === 'view-recent').flatView = false; st.flatView = false; delete st.recentFlatV1; localStorage.setItem('treeflow_state_v1', JSON.stringify(st)); });
  await p.reload(); await p.waitForTimeout(250);
  ok(await p.evaluate(() => { const st = window.TreeFlowApp.getState(); return st.flatView && st.views.find(v => v.id === 'view-recent').flatView; }), 'existing saved state moves to flat');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
