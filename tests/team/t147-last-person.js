// A new task starts with the person last chosen in the sheet, before the person filter.
const { chromium } = require('playwright');
const { ok, wait, until, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  const filter = (p, v) => p.evaluate((v) => { const s = window.TreeFlowApp.getState(); s.personFilter = v; s.focusedTaskId = null; window.TreeFlowApp.render(); }, v);
  const open = async (p) => { if (await p.isVisible('.tbx-close')) { await p.click('.tbx-close'); await wait(250); } await p.evaluate(() => document.getElementById('fab-add-task').click()); await wait(250); };
  const chip = async (p) => (await p.textContent('#sheet-assign-chip .box-text')).trim();
  const create = async (p, t) => { await p.fill('#task-title-input', t); await p.click('#btn-save-task'); await wait(400); };
  const who = (p, t) => p.evaluate((t) => { const x = window.TreeFlowApp.getState().tasks.find(a => a.title === t); return x && (x.assigneeUid || null); }, t);
  const discard = async (p) => { await p.fill('#task-title-input', ''); await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(200); };
  await filter(A, ub); await open(A); ok(/Dev/.test(await chip(A)), 'nothing chosen yet: the filter: ' + await chip(A)); await create(A, 'One');
  await filter(A, ua); await open(A); ok(/Me/.test(await chip(A)), 'a filled-in person is not a choice: ' + await chip(A));
  await A.click('#sheet-assign-chip'); await wait(250);
  await A.click('#pick-backdrop .pick-item:has-text("Olivia Owner")'); await wait(150);
  await A.click('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150);
  await A.click('#pick-backdrop .pick-link'); await wait(200);
  await create(A, 'Two'); ok(await who(A, 'Two') === ub, 'created for Dev');
  await open(A); ok(/Dev/.test(await chip(A)), 'next task: Dev first, though the filter is on me: ' + await chip(A));
  await create(A, 'Three'); ok(await who(A, 'Three') === ub, 'and it is saved for Dev');
  await open(A); await A.click('#sheet-assign-chip'); await wait(200); await A.click('#pick-backdrop .pick-item:has-text("Nobody")'); await wait(150); await create(A, 'Four');
  await open(A); ok(!/Dev|Me/.test(await chip(A)), 'unassigned: the next one starts with nobody: ' + await chip(A)); await discard(A);
  // Someone who left the team
  await A.evaluate(() => localStorage.setItem('treeflow_team_last_picks', JSON.stringify({ people: ['gone'] })));
  await open(A); ok(/Me/.test(await chip(A)), 'person left: the filter again: ' + await chip(A)); await discard(A);
  // A developer can't start with someone they may not assign
  await B.evaluate((u) => localStorage.setItem('treeflow_team_last_picks', JSON.stringify({ people: [u] })), ua);
  await open(B); ok(/Me/.test(await chip(B)), 'not allowed to assign: me: ' + await chip(B)); await discard(B);
  await done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
