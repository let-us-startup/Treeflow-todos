// Repeating tasks in Reports: each round counts on the day it was ticked off, for whoever did it.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
const task = (p, title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
const rowSel = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}"))`;
const menu = async (p, item) => { await p.click('#btn-more'); await wait(150); await p.click(`#team-menu-items [data-team="${item}"]`); await wait(250); };

// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; const today = await pg.$('#pick-done-today'); await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' || cur === 'Done for today' ? 'Open' : today ? 'Done for today' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B);
  await local(A, `const n = Date.now(); const d = new Date(); const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    st.tasks.push({ id: 'R', title: 'Standup notes', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: iso, estimateMin: 15, repeatDays: [0,1,2,3,4,5,6] });`, {});
  await until(async () => !!(await task(B, 'Standup notes')));
  await B.click(rowSel('Standup notes') + ' .task-checkbox'); await wait(400);
  await pickToggle(B);
  let t = await task(B, 'Standup notes');
  ok(!t.completed && t.doneLog && t.doneLog.length === 1 && t.doneLog[0].by === ub, 'round logged for the developer');
  ok(await until(async () => ((await task(A, 'Standup notes')).doneLog || []).length === 1), 'owner receives the round');
  // done today hides it in Plan (completed tasks are hidden there now): show them, then tick again
  await until(async () => !(await A.locator(rowSel('Standup notes')).count())); // the screen has caught up
  await A.click('#btn-list-more'); await A.click('#btn-done-toggle'); await wait(300);
  // The owner did the next round (days are one apart in life; here the same day)
  await local(A, `const t = st.tasks.find(x => x.id === 'R'); t.doneLog = [...t.doneLog, { at: Date.now(), by: a, spentMs: 0, estMin: 15 }]; t.updatedAt = Date.now();`, await uidOf(A));
  ok(await until(async () => ((await task(B, 'Standup notes')).doneLog || []).length === 2), 'second round (owner) syncs back');
  await menu(A, 'reports');
  const rp = await A.innerText('#reports-backdrop .rp-body');
  ok(/2\s*tasks done/.test(rp), 'team total counts both rounds: ' + (rp.match(/\d+\s*tasks done/) || [''])[0]);
  ok(/Dev Eloper[\s\S]*?1 done/.test(rp), 'developer credited with 1');
  await A.click('#reports-backdrop [data-range="last"]'); await wait(150);
  ok(/0\s*tasks done/.test(await A.innerText('#reports-backdrop .rp-body')), 'not counted last week');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
