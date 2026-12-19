// Workload by day: per person, tasks due that day (today and this week carry overdue ones), done vs left, hours.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B);
  const d = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    const mon = new Date(); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0);
    const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(12, 0, 0, 0);
    return { today: iso(0), yest: iso(-1), week: iso(-((new Date().getDay() + 6) % 7)), yAt: y.getTime(), yInWeek: y.getTime() >= mon.getTime() }; });
  await local(A, `const n = Date.now(), b = a.ub, D = a.d;
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '', assigneeUid: b }, x);
    st.tasks.push(
      T('t1', 'Write spec', { dueDate: D.today, estimateMin: 60 }),
      T('t2', 'Fix bug', { dueDate: D.today, estimateMin: 30, completed: true, completedAt: n, completedBy: b }),
      T('t3', 'Late thing', { dueDate: D.yest, estimateMin: 45 }),
      T('t4', 'Old done', { estimateMin: 20, completed: true, completedAt: D.yAt, completedBy: b }),
      T('t5', 'Week plan', { plannedWeek: D.week, estimateMin: 120 }),
      T('t6', 'No estimate', { dueDate: D.today }),
      T('t7', 'Someday', { estimateMin: 600 }));`, { ub, d });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 7);
  const open = async (p) => { await p.click('#mode-team'); await wait(250); };
  const card = (p, uid) => p.innerText(`#team-page .wl-card[data-person="${uid}"]`);
  const range = async (p, r) => { await p.click(`#team-page [data-range="${r}"]`); await wait(200); };
  // the developer sees their own day too
  ok(await B.isVisible('#mode-team'), 'Team tab shows on the team site');
  await open(B);
  ok(/active/.test(await B.getAttribute('#mode-team', 'class')) && !(await B.isVisible('#task-output')) && !(await B.isVisible('#fab-add-task')), 'Team tab: page in the main area, task list and + hidden');
  await range(B, 'today');
  let c = await card(B, ub);
  ok(/1 of 4 done/.test(c) && /3 left · 2h 15m total · 1h 45m left/.test(c), 'today: 4 tasks, 1 done, hours ' + JSON.stringify(c));
  ok(/1 overdue/.test(c) && /1 not estimated/.test(c), 'today: overdue and not estimated flagged');
  ok(!/Someday/.test(c), 'undated open task left out');
  ok(/Team · 4 tasks · 1 done · 3 left/.test(await B.innerText('#team-page .wl-team')), 'team totals');
  await shot(B, 'team-workload-today');
  await range(B, 'yesterday');
  c = await card(B, ub);
  ok(/1 of 2 done/.test(c) && /1 left · 1h 5m total · 45m left/.test(c), 'yesterday: Late thing left, Old done done ' + JSON.stringify(c));
  await range(B, 'tomorrow');
  ok(/Nothing due/.test(await card(B, ub)), 'tomorrow: nothing');
  await range(B, 'week');
  c = await card(B, ub);
  const exp = d.yInWeek ? '2 of 6 done' : '1 of 5 done';
  ok(c.includes(exp) && /4 left · .* total · 3h 45m left/.test(c), `week: planned task joins (${exp}) ` + JSON.stringify(c));
  // range remembered
  await B.reload(); await wait(1500);
  ok(await B.isVisible('#team-page .wl-card'), 'still on the Team tab after reload');
  ok(await B.getAttribute('#team-page [data-range="week"]', 'aria-selected') === 'true', 'range remembered');
  // finishing a task updates the numbers live
  await B.click('#team-page [data-range="today"]'); await wait(200);
  await local(A, `const t = st.tasks.find(t => t.id === 't1'); t.completed = true; t.completedAt = Date.now(); t.completedBy = a;`, ub);
  ok(await until(async () => /2 of 4 done/.test(await card(B, ub))), 'live update after a teammate ticks one off');
  await B.click('#mode-plan'); await wait(250);
  ok(!(await B.isVisible('#team-page .wl-card')) && await B.isVisible('#task-output') && /active/.test(await B.getAttribute('#mode-plan', 'class')), 'Plan takes you back to the tasks');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
