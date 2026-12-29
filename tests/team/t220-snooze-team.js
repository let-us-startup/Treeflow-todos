// "Hide for a few hours" in a team: only for the person who did it, also on their other devices; nothing on the task itself.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now(), d = new Date().toLocaleDateString('en-CA'); ['r', 's'].forEach((id, i) => st.tasks.push({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n, order: i, dueDate: d, startDate: '', assigneeUid: null, assigneeUids: [a.ub, a.ua] }));`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  const go = async (p) => { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; document.getElementById('mode-execute').click(); s.groupByPrimary = 'timeline'; s.groupBySecondary = 'none'; s.collapsedGroupKeys = {}; window.TreeFlowApp.render(); }); await wait(300); };
  await go(A); await go(B);
  const row = (id, p) => p.locator(`#task-output .group-section .task-row[data-task-id="${id}"]`).first(), seen = (id, p) => row(id, p).isVisible(), task = (p) => p.evaluate(() => JSON.stringify(window.TreeFlowApp.getState().tasks.find(t => t.id === 'r')));
  const was = await task(A);
  await row('r', B).locator('.task-checkbox').click(); await wait(300); ok(/only for you/.test(await B.innerText('#pick-snooze')), 'says it is only for you'); await B.click('#pick-snooze'); await wait(300);
  ok(/Only for you: others still see it/.test(await B.innerText('#pick-backdrop')), 'and in the box'); await B.click('#pick-backdrop .pick-item:has-text("2 hours")'); await wait(400);
  ok(!(await seen('r', B)) && await seen('s', B), 'gone for the teammate'); await wait(1800); ok(await seen('r', A) && await task(A) === was, 'the owner still has it, the task itself is unchanged');
  // On another device of theirs (a fresh copy of the app)
  await B.evaluate(() => { const k = 'treeflow_team_state_v1', s = JSON.parse(localStorage.getItem(k)); delete s.snoozed; localStorage.setItem(k, JSON.stringify(s)); window.TreeFlowApp.getState = () => s; }); await B.reload();
  ok(await until(() => B.evaluate(() => ((window.TreeFlowApp.getState() || {}).snoozed || {}).r > Date.now())), 'also hidden on their other devices'); await go(B); ok(!(await seen('r', B)), 'out of the list there');
  await B.click('.snooze-line'); await wait(300); await row('r', B).locator('[data-unsnooze]').click(); await wait(400); ok(await seen('r', B) && !(await B.locator('.snooze-line').count()), 'Unhide');
  await wait(1500); await B.reload(); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2)); await wait(800); ok(await B.evaluate(() => !(window.TreeFlowApp.getState().snoozed || {}).r), 'stays unhidden');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
