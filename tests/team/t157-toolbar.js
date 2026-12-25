// Inside a task the people filter stays above the card, and works on its subtasks.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser); const a = await uidOf(A), d = await uidOf(B);
  await local(A, `let n = Date.now(); const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n--, updatedAt: n }, x);
    st.tasks.push(T('t', 'Launch app v1', { estimateMin: 30 }), T('m', 'Mine', { parentId: 't', assigneeUid: a.a }), T('h', 'Theirs', { parentId: 't', assigneeUid: a.d }))`, { a, d });
  await A.tap('#mode-plan'); await wait(300);
  const pos = () => A.evaluate(() => { const r = document.getElementById('person-filter-chip').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)].join(); });
  const was = await pos();
  await A.tap('.task-row[data-task-id="t"] .task-title-btn'); await wait(400); await shot(A, 'team-in-task-toolbar');
  ok(await A.isVisible('.context-toolbar #person-filter-chip') && await pos() === was, 'the people filter is in the same place: ' + was);
  await A.tap('#person-filter-chip'); await wait(300); ok(await A.isVisible('#pick-backdrop.open'), 'a tap opens the list of people');
  await A.locator('#pick-backdrop .pick-name', { hasText: 'Dev' }).first().tap(); await wait(400);
  const rows = await A.$$eval('#task-output .task-row', e => e.map(x => x.dataset.taskId).join()); ok(rows === 'h' && await A.isVisible('.focused-root-card'), 'picking someone shows just their subtasks, still inside the task: ' + rows);
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
