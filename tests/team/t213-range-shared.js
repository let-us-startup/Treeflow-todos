// "Done for today" on a shared task with a date range: each person's own day, their own list; tomorrow it is back.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ub = await uidOf(B), ua = await uidOf(A);
  const day = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); };
  await local(A, `const n = Date.now(); st.tasks.push(...['r', 'mine'].map(id => ({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, startDate: a.s, dueDate: a.d, assigneeUid: id === 'mine' ? a.ub : null, assigneeUids: id === 'r' ? [a.ub, a.ua] : null })), { id: 'k', title: 'Task k', parentId: 'mine', completed: false, tagIds: [], createdAt: n, updatedAt: n, assigneeUid: a.ua, dueDate: '' });`, { ua, ub, s: day(-1), d: day(3) });
  const get = (id, p) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id), id);
  await until(async () => !!(await get('mine', B)) && !!(await get('k', B)));
  for (const p of [A, B]) { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; document.getElementById('mode-plan').click(); s.showCompleted = false; s.showHiddenParents = false; window.TreeFlowApp.render(); }); await wait(300); }
  const row = (id, p) => p.locator(`#task-output .task-row[data-task-id="${id}"]`).first(), seen = (id, p) => row(id, p).isVisible();
  const pick = async (id, name, p) => { await row(id, p).locator('.task-checkbox').click(); await wait(300); await p.click(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await wait(400); };
  await pick('r', 'Done for today', B); let t = await get('r', B);
  ok(t.dayDone[ub] && !t.dayDone[ua] && !t.completed && !t.doneBy && !(await seen('r', B)), 'teammate: gone from their list only');
  ok(await until(async () => ((await get('r', A)) || {}).dayDone), 'saved for the team'); ok(await seen('r', A), 'still in the owner\'s list');
  await pick('r', 'Done for today', A); t = await get('r', A); ok(t.dayDone[ub] && t.dayDone[ua] && t.dueDate === day(3) && !(await seen('r', A)), 'both: kept side by side, dates the same');
  await pick('mine', 'Done for today', B); ok(await until(async () => ((await get('mine', A)) || {}).dayDone), 'their own task'); ok(await seen('k', A), 'a subtask that is someone else\'s stays in that person\'s list');
  // Reminders: quiet for the rest of that day
  const w = await import(require('path').resolve(__dirname, '../../worker/push.js')), T = await A.evaluate(() => window.TreeFlowApp.remindTasks()), rem = { on: 'daily', days: [] }, rings = (id, u, n) => w.rings(rem, T[id], u, day(n));
  ok(!rings('mine', ub, 0) && !rings('r', ua, 0) && !rings('r', ub, 0), 'no reminder any more today: ' + T.r); ok(rings('mine', ub, 1) && rings('r', ua, 1), 'tomorrow it rings again'); ok(rings('k', ua, 0), 'the other person\'s subtask still does');
  ok(!w.rings(rem, `${day(-1)}|${day(3)}|||${day(0)}:${ub}`, ub, day(0)) && w.rings(rem, `${day(-1)}|${day(3)}|||${day(0)}:${ub}`, ua, day(0)), 'only for the one who is done');
  await local(A, `const t = st.tasks.find(x => x.id === 'r'); t.dayDone = Object.fromEntries(Object.keys(t.dayDone).map(k => [k, Date.now() - 86400000])); t.updatedAt = Date.now();`); await wait(300);
  ok(await seen('r', A) && await until(() => seen('r', B)), 'a day later it is back for both');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
