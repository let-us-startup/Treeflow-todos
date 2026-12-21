// Parents whose subtasks are all done stay visible (old saved data is switched over once).
const { chromium, devices } = require('playwright');
const path = require('path');
const APP = 'file://' + path.resolve(__dirname, '../public/index.html');
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  console.log('fresh: hide setting =', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).hideDoneParents), '| filter box checked =', await p.$eval('#chk-hide-done-parents', e => e.checked));
  // Simulate old saved data: hiding on, no migration flag yet
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    const T = (id, title, parentId, extra = {}) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: Date.now() - 1e5 + id.charCodeAt(0), dueDate: '', ...extra });
    s.tasks = [T('P', 'Launch', null), T('a', 'Step A', 'P', { completed: true }), T('b', 'Step B', 'P'), T('Q', 'Other', null)];
    s.hideDoneParents = true; delete s.keepDoneParentsV1; s.showCompleted = true;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  console.log('old data after load: hide setting =', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).hideDoneParents));
  // Finish the last subtask
  await p.tap('#task-output .task-row:has(.task-title-btn:text-is("Step B")) .task-checkbox'); await p.waitForTimeout(200);
  await pickToggle(p);
  const titles = await p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()));
  console.log('rows after finishing last subtask:', titles.join(', '));
  console.log('"hidden" note shown:', await p.$('#hidden-done-note') !== null, '| toast:', JSON.stringify(await p.textContent('#toast')));
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
