// Goals in a team: anyone can mark one, everyone sees it, and the person filter keeps the goals you work on.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const t = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: Date.now() }, x);
    st.tasks.push(t('big', 'Launch app', { assigneeUid: a.ua }), t('mid', 'Chat page', { parentId: 'big' }), t('job', 'Sound', { parentId: 'mid', assigneeUid: a.ub }), t('oth', 'Owner only', { assigneeUid: a.ua }));`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 4));
  const G = '.extra-group[data-group-id="goals"]';
  const goals = (p) => p.$$eval(G + ' .task-title-btn', e => e.map(x => x.textContent.trim()).sort().join(','));
  const show = (p, who) => p.evaluate((who) => { const s = window.TreeFlowApp.getState(); s.personFilter = who; s.focusedTaskId = null; window.TreeFlowApp.render(); document.getElementById('mode-execute').click(); s.showGoals = true; window.TreeFlowApp.render(); }, who);
  // The developer marks the owner's task in the sheet
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; s.focusedTaskId = null; window.TreeFlowApp.render(); document.getElementById('mode-plan').click(); }); await wait(300);
  await B.evaluate(() => [...document.querySelectorAll('#task-output .task-row')].find(r => r.dataset.taskId === 'big').querySelector('[title="Edit task"]').click()); await wait(300);
  await B.click('#sheet-more-chip'); await B.click('#more-goal'); await B.click('#btn-save-task');
  ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'big').isGoal === true)), 'a teammate can mark a goal, and the owner gets it');
  await show(A, null); ok(await until(async () => (await goals(A)) === 'Launch app'), 'in the owner\'s Goals: ' + await goals(A));
  await show(B, ub); await wait(200);
  ok(await goals(B) === 'Launch app', 'Mine: the owner\'s goal shows, there is work of mine in it: ' + await goals(B));
  const line = () => B.locator('.group-section:not(.extra-group) .task-row[data-task-id="job"] .row-goal').first().innerText().catch(() => '');
  ok(/Launch app/.test(await line()), 'my task shows it, though the goal isn\'t mine: ' + await line());
  await local(A, `st.tasks.find(t => t.id === 'oth').isGoal = true; st.tasks.find(t => t.id === 'oth').updatedAt = Date.now();`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'oth').isGoal === true)); await wait(200);
  ok(await goals(B) === 'Launch app', 'a goal with nothing of mine stays out of Mine: ' + await goals(B));
  await show(B, null); ok(await until(async () => (await goals(B)) === 'Launch app,Owner only'), 'Everyone: all goals');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
