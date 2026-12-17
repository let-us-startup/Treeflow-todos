// Inside a task, the person and This week filters show on the task card (they still apply there).
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const titles = (p) => p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()));
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now(); const T = (id, title, parentId, extra) => st.tasks.push(Object.assign({ id, title, parentId, completed: false, tagIds: [], createdAt: n + st.tasks.length, dueDate: '' }, extra));
    T('P', 'Project', null, { assigneeUid: a[0] });
    T('P1', 'Owner part', 'P');
    T('P2', 'Dev part', 'P', { assigneeUid: a[1] });`, [ua, ub]);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) >= 3);
  await B.tap('#person-filter-chip'); await wait(200);
  await B.tap('#pick-backdrop .pick-item:has-text("Mine")'); await wait(300);
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = 'P'; window.TreeFlowApp.render(); }); await wait(300);
  ok(await B.isVisible('.focused-root-card #person-filter-chip'), 'person chip on the card');
  ok((await B.textContent('.focused-root-card #person-filter-chip')).includes('Mine'), 'it says Mine');
  const t = await titles(B);
  ok(t.includes('Dev part') && !t.includes('Owner part'), 'filter still applies inside: ' + t.join(', '));
  await shot(B, 'team-filter-on-card');
  // change it from the card
  await B.tap('.focused-root-card #person-filter-chip'); await wait(200);
  await B.tap('#pick-backdrop .pick-item:has-text("Everyone")'); await wait(300);
  const t2 = await titles(B);
  ok(t2.includes('Owner part') && t2.includes('Dev part'), 'Everyone from the card shows all subtasks');
  ok(await B.isVisible('.focused-root-card #person-filter-chip'), 'still on the card after changing');
  // This week chip rides along when on
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.weekFilter = true; window.TreeFlowApp.render(); }); await wait(300);
  ok(await B.isVisible('.focused-root-card #week-filter-chip'), 'This week chip on the card');
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.weekFilter = false; s.focusedTaskId = null; window.TreeFlowApp.render(); }); await wait(300);
  ok(await B.isVisible('.context-toolbar #person-filter-chip'), 'back in the top bar after leaving');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
