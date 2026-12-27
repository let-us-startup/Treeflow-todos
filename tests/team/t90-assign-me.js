// New tasks are yours by default; under a parent with a person they follow that person; you can change or clear it.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
const task = (p, title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
const closeModals = (p) => p.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open')));

(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `st.tasks.push({ id: 'P', title: 'Payments', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: '', assigneeUid: a });`, ub);
  await until(async () => !!(await task(B, 'Payments')));

  // Owner: new top-level task
  await A.tap('#fab-add-task'); await wait(250);
  ok(/Me/.test(await A.innerText('#sheet-assign-chip')) && await A.$eval('#sheet-assign-chip', e => e.classList.contains('set')), 'sheet starts with "Me"');
  await A.fill('#task-title-input', 'Owner thing'); await A.tap('#btn-save-task'); await wait(300); await closeModals(A);
  ok((await task(A, 'Owner thing')).assigneeUid === ua, 'saved as the owner\'s');

  // Developer: new task is theirs too
  await B.tap('#fab-add-task'); await wait(250);
  ok(/Me/.test(await B.innerText('#sheet-assign-chip')), 'developer\'s sheet starts with "Me"');
  await B.fill('#task-title-input', 'Dev thing'); await B.tap('#btn-save-task'); await wait(300); await closeModals(B);
  ok(await until(async () => { const t = await task(A, 'Dev thing'); return t && t.assigneeUid === ub; }), 'saved as the developer\'s (rules allow it)');

  // Under a parent with a person: follows the parent
  await A.evaluate(() => { const st = window.TreeFlowApp.getState(); st.focusedTaskId = 'P'; window.TreeFlowApp.render(); });
  await wait(200);
  await A.tap('#fab-add-task'); await wait(250);
  ok(/\(parent\)/.test(await A.innerText('#sheet-assign-chip')), 'under Payments: chip shows the parent\'s person — ' + (await A.innerText('#sheet-assign-chip')).trim());
  await A.fill('#task-title-input', 'Refunds'); await A.tap('#btn-save-task'); await wait(300); await closeModals(A);
  ok((await task(A, 'Refunds')).assigneeUid == null, 'subtask left to follow its parent');
  await A.evaluate(() => { const st = window.TreeFlowApp.getState(); st.focusedTaskId = null; window.TreeFlowApp.render(); });
  await wait(200);

  // Clearing it keeps it unassigned
  await A.tap('#fab-add-task'); await wait(250);
  // the sheet now starts in the last opened task (Payments); put this one at the top level
  await A.tap('#loc-trigger'); await wait(150);
  await A.tap('#loc-dd-list .loc-opt-name:text-is("Top level")'); await wait(150);
  await A.tap('#sheet-assign-chip'); await wait(200); await A.tap('#pick-backdrop .pick-item:has-text("Nobody")'); await wait(100);
  ok(/Add/.test(await A.innerText('#sheet-assign-chip')), 'cleared: chip reads Assign');
  await A.fill('#task-title-input', 'Nobody thing'); await A.tap('#btn-save-task'); await wait(300); await closeModals(A);
  ok((await task(A, 'Nobody thing')).assigneeUid == null, 'saved with nobody');

  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
