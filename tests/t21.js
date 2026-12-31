const { chromium, devices } = require('./with-priority');
(async () => {
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  // This test covers the optional "Hide completed tasks (incl. parents…)" filter, which is now off by default.
  await p.addInitScript(() => { try { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); if (s) { s.hideDoneParents = true; s.keepDoneParentsV1 = true; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); } } catch (_) {} });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const vis = () => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent).map(x => x.querySelector('.task-title-btn').textContent.slice(0, 16) + (x.querySelector('.task-checkbox.checked') ? '✓' : '')).join(' / '));
  const note = async () => (await p.$('#hidden-done-note')) ? (await p.textContent('#hidden-done-note')).slice(0, 34) : '(none)';
  const log = async (label) => console.log(`${label.padEnd(26)} note: ${(await note()).padEnd(36)} visible: ${await vis()}`);
  for (const view of ['Plan', 'Focus']) {
    console.log(`===== ${view}`);
    await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(150);
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.hideDoneParents = true; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }); await p.reload(); await p.waitForTimeout(150);
    await (view === 'Plan' ? p.tap('#mode-plan') : p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time'))); await p.waitForTimeout(100);
    await p.tap('.task-title-btn >> text=Launch TreeFlow v1 Release'); await p.waitForTimeout(150);
    // add two subtasks inside, then tick things off by tapping
    for (const [title] of [['Write release notes'], ['Tag the build']]) {
      await p.tap('#fab-add-task'); await p.waitForTimeout(200); await p.fill('#task-title-input', title); await p.tap('#btn-save-task'); await p.waitForTimeout(250);
      if (await p.evaluate(() => document.getElementById('time-snackbar').classList.contains('show'))) await p.tap('#ts-dismiss');
    }
    await log('drilled in');
    const tick = async (t) => { const r = p.locator('#task-output .task-row').filter({ has: p.locator('.task-title-btn', { hasText: t }) }).first(); if (!(await r.isVisible())) { await p.tap('#btn-list-more'); await p.tap('#btn-expand-collapse-all').catch(()=>{}); } await r.locator('.task-checkbox').tap(); await pickToggle(p); await p.waitForTimeout(250); await log('ticked ' + t.slice(0, 14)); };
    await tick('Verify backup');
    await tick('Write release');
    for (let i = 0; i < 4; i++) { await p.tap('#hidden-done-note'); await p.waitForTimeout(300); await log('tap note #' + (i + 1)); }
  }
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
