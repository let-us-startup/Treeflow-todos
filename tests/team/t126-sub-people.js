// Subtask details in team mode: the owner gives a subtask to Dev from the subtask's sheet; it's created
// with Dev as its person and reaches Dev. A subtask with nobody picked follows its parent.
const { chromium } = require('playwright');
const { ok, wait, until, uidOf, shot, twoPeople, done } = require('./helpers');
const task = (p, title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B);
  await A.tap('#fab-add-task'); await wait(250);
  await A.fill('#task-title-input', 'Launch');
  await A.tap('#btn-add-subrow'); await A.fill('#sub-list .sub-row >> nth=0 >> .sub-input', 'Dev part');
  await A.tap('#btn-add-subrow'); await A.fill('#sub-list .sub-row >> nth=1 >> .sub-input', 'Follows parent');
  await A.tap('#sub-list .sub-row >> nth=0 >> [data-act="more"]'); await wait(200);
  await A.tap('#sheet-assign-chip'); await wait(250);
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(200);
  if (await A.isVisible('#pick-backdrop.open .pick-link')) { await A.tap('#pick-backdrop .pick-link'); await wait(200); }
  ok(/Dev/.test(await A.innerText('#sheet-assign-chip')), 'subtask sheet: chip shows Dev');
  await A.tap('#btn-save-task'); await wait(250);
  ok(/👤 Dev/.test(await A.textContent('#sub-list .sub-row >> nth=0 >> .sub-meta')), 'row summary shows Dev');
  await shot(A, 'sub-people');
  await A.tap('#btn-save-task'); await wait(500);
  const sub = await task(A, 'Dev part'), parent = await task(A, 'Launch'), other = await task(A, 'Follows parent');
  ok(sub && sub.parentId === parent.id && (sub.assigneeUid === ub || (sub.assigneeUids || []).includes(ub)), 'Dev part saved as Dev\'s');
  ok(other && !other.assigneeUid && !(other.assigneeUids || []).length, 'the other subtask follows its parent');
  ok(await until(async () => { const t = await task(B, 'Dev part'); return t && (t.assigneeUid === ub || (t.assigneeUids || []).includes(ub)); }), 'Dev receives it, assigned to them');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
