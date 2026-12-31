// The show/hide-completed switch is always in the same place (except Activity, where finished tasks always show), even when a view has nothing done (dimmed, ✓ 0).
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
    s.tasks = [{ id: 'a', title: 'Write spec', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const btn = '#btn-done-toggle';
  for (const mode of ['execute', 'plan']) {
    await p.tap(`#top-modes [data-mode="${mode}"]`); await p.waitForTimeout(250);
    if (mode === 'execute') {
      const n = await p.locator('#views-bar .view-chip').count();
      for (let i = 0; i < n; i++) {
        await p.locator('#views-bar .view-chip').nth(i).tap(); await p.waitForTimeout(250);
        const name = await p.locator('#views-bar .view-chip').nth(i).evaluate(e => e.firstChild.textContent.trim());
        ok(await p.isVisible(`#list-more:has(${btn}:not([hidden]):not([style*=none])) #btn-list-more`), `visible in Execute › ${name}`);
      }
    } else ok(await p.isVisible(`#list-more:has(${btn}:not([hidden]):not([style*=none])) #btn-list-more`), 'visible in ' + mode);
  }
  ok((await p.textContent(btn)).includes('✓ 0') && await p.$eval(btn, e => e.classList.contains('empty')), 'nothing done: dimmed ✓ 0');
  await p.tap('#btn-list-more'); await p.tap(btn); await p.waitForTimeout(200);
  ok((await p.textContent('#toast')).includes('No completed tasks here yet'), 'tap says there is nothing to show');
  // tick the task: the switch counts it and works
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(250);
  await p.tap('.task-node:has-text("Write spec") .task-checkbox >> nth=0'); await p.waitForTimeout(300);
  await pickToggle(p);
  await p.evaluate(() => { const e = document.getElementById('time-snackbar'); e && e.classList.remove('show'); });
  ok((await p.textContent(btn)).includes('✓ 1') && !(await p.$eval(btn, e => e.classList.contains('empty'))), 'after ticking: ✓ 1, not dimmed');
  // inside a task with no done subtasks: still there on the card
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.push({ id: 'b', title: 'Launch', parentId: null, completed: false, tagIds: [], createdAt: 2, updatedAt: 2 }, { id: 'b1', title: 'Step', parentId: 'b', completed: false, tagIds: [], createdAt: 3, updatedAt: 3 }); s.focusedTaskId = 'b'; window.TreeFlowApp.render(); });
  await p.waitForTimeout(300);
  ok(await p.isVisible('#list-more:has(#btn-done-toggle:not([hidden]):not([style*=none])) #btn-list-more'), 'above an opened task card even with nothing done');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
