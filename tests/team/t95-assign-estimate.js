// Assign picker: set the task's estimate at the top; every person's "+…" updates. Also from the task sheet.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
const task = (p, title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
const rowSel = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}"))`;
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `const n = Date.now();
    st.tasks.push({ id: 'X', title: 'Fix login', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '' },
      { id: 'K', title: 'Big one', parentId: null, completed: false, tagIds: [], createdAt: n + 1, dueDate: '' },
      { id: 'K1', title: 'Part', parentId: 'K', completed: false, tagIds: [], createdAt: n + 2, dueDate: '', estimateMin: 90 });`, {});
  await wait(400);
  await A.tap(`${rowSel('Fix login')} [data-quick="assign"]`); await wait(250);
  ok(/No estimate yet/.test(await A.innerText('#pick-backdrop .pick-est')), 'strip: No estimate yet');
  ok(!/\+/.test(await A.innerText('#pick-backdrop .pick-list')), 'no "+" yet');
  await A.tap('#pick-backdrop .pick-est-chip[data-min="30"]'); await wait(250);
  ok((await task(A, 'Fix login')).estimateMin === 30, 'estimate saved: 30m');
  ok(await A.isVisible('#pick-backdrop.open'), 'picker stays open');
  ok(/\+30m/.test(await A.innerText('#pick-backdrop .pick-list')), 'people show +30m');
  ok(/⏱ 30m/.test(await A.innerText('#pick-backdrop .pick-est')) && await A.isVisible('#pick-backdrop .pick-est-change'), 'strip shows 30m · change');
  await shot(A, 'assign-estimate');
  await A.tap('#pick-backdrop .pick-est-change'); await wait(150);
  await A.tap('#pick-backdrop .pick-est-other'); await wait(100);
  await A.fill('#pick-backdrop .pick-est-form input', '1h 30m'); await A.press('#pick-backdrop .pick-est-form input', 'Enter'); await wait(250);
  ok((await task(A, 'Fix login')).estimateMin === 90, 'Other: 1h 30m saved');
  ok(/\+1h 30m|\+1\.5h/.test(await A.innerText('#pick-backdrop .pick-list')), 'people show the new add');
  ok(await until(async () => (await task(B, 'Fix login')).estimateMin === 90), 'teammate gets the estimate');
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(300);
  await A.tap('#pick-backdrop .pick-link'); await wait(300); // Done
  ok(await until(async () => (await task(B, 'Fix login')).assigneeUid === await B.evaluate(() => window.__tfTeam.user.uid)), 'then assigning (after the estimate synced) works');
  // Parent with estimated subtasks: shows the total, no picks
  await A.tap(`${rowSel('Big one')} [data-quick="assign"]`); await wait(250);
  ok(/from subtasks/.test(await A.innerText('#pick-backdrop .pick-est')) && !(await A.$('#pick-backdrop .pick-est-chip')), 'from subtasks: total shown, no picks');
  await A.evaluate(() => document.querySelector('#pick-backdrop .icon-btn').click());
  // From the task sheet (new task)
  await A.tap('#fab-add-task'); await wait(250);
  await A.fill('#task-title-input', 'Sheet one');
  await A.tap('#sheet-assign-chip'); await wait(250);
  ok(/No estimate yet/.test(await A.innerText('#pick-backdrop .pick-est')), 'sheet: strip shows');
  await A.tap('#pick-backdrop .pick-est-chip[data-min="60"]'); await wait(250);
  ok(/1h/.test(await A.innerText('#sheet-chips')), 'sheet estimate chip shows 1h');
  await A.tap('#pick-backdrop .pick-item >> nth=0'); await wait(200);
  await A.tap('#pick-backdrop .pick-link'); await wait(200); // Done
  await A.tap('#btn-save-task'); await wait(300);
  ok((await task(A, 'Sheet one')).estimateMin === 60, 'saved with the estimate from the picker');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
