// Person filter: only that person's tasks, with a path above rows whose parent belongs to someone else.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const mainTitles = (p) => p.$$eval('#task-output > .task-list .task-title-btn', els => els.map(e => e.textContent.trim()));
const topRows = (p) => p.$$eval('#task-output > .task-list > .task-node', ns => ns.map(n => n.querySelector('.task-row')).map(r => ({ title: r.querySelector('.task-title-btn').textContent.trim(), path: r.querySelector('.row-path') ? r.querySelector('.row-path').innerText.replace(/\s+/g, ' ').trim() : '' })));

(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now(); const T = (id, title, parentId, extra) => st.tasks.push(Object.assign({ id, title, parentId, completed: false, tagIds: [], createdAt: n + st.tasks.length, dueDate: '' }, extra));
    T('W', 'Website', null, { assigneeUid: a[0] });
    T('WP', 'Payments', 'W');
    T('WS', 'Stripe keys', 'WP', { assigneeUid: a[1] });
    T('WR', 'Refunds', 'WP');
    T('M', 'Mobile app', null, { assigneeUid: a[1] });
    T('MR', 'Release', 'M');
    T('MB', 'Build', 'MR');
    T('D1', 'A', null, { assigneeUid: a[0] }); T('D2', 'B', 'D1'); T('D3', 'C', 'D2'); T('D4', 'D', 'D3'); T('D5', 'Deep one', 'D4', { assigneeUid: a[1] });`, [ua, ub]);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) >= 12);
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.allExpandedState = true; s.collapsedTaskIds = {}; window.TreeFlowApp.render(); });

  // Developer picks "Mine"
  await B.tap('#person-filter-chip'); await wait(200);
  await B.tap('#pick-backdrop .pick-item:has-text("Mine")'); await wait(300);
  const all = await mainTitles(B), tops = await topRows(B);
  ok(!all.includes('Website') && !all.includes('Payments') && !all.includes('Refunds') && !all.includes('A'), 'other people\'s parent tasks are gone: ' + all.join(', '));
  const sk = tops.find(t => t.title === 'Stripe keys');
  ok(sk && sk.path === 'Website › Payments', 'Stripe keys is a top row with path "Website › Payments": ' + JSON.stringify(sk));
  const mob = tops.find(t => t.title === 'Mobile app');
  ok(mob && mob.path === '', 'own top-level task has no path');
  ok(all.includes('Release') && all.includes('Build') && !tops.some(t => t.title === 'Release' || t.title === 'Build'), 'own subtasks stay nested under Mobile app');
  const deep = tops.find(t => t.title === 'Deep one');
  ok(deep && deep.path === 'A › … › C › D', 'long paths are shortened: ' + JSON.stringify(deep));
  await shot(B, 'team-mine-paths');

  // Tapping a path part opens that task
  await B.tap(`#task-output .task-row:has(.task-title-btn:text-is("Stripe keys")) .row-path-btn:text-is("Payments")`); await wait(300);
  ok(await B.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'WP', 'tapping "Payments" in the path opens Payments');
  const inFocus = await topRows(B);
  ok(inFocus.length === 1 && inFocus[0].title === 'Stripe keys' && inFocus[0].path === '', 'inside Payments, Stripe keys shows without a path: ' + JSON.stringify(inFocus));
  await B.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = 'W'; window.TreeFlowApp.render(); }); await wait(200);
  const inW = await topRows(B);
  ok(inW.length === 1 && inW[0].title === 'Stripe keys' && inW[0].path === 'Payments', 'inside Website, the path starts below it: ' + JSON.stringify(inW));
  await B.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); }); await wait(200);

  // Filter off → normal tree again
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; window.TreeFlowApp.render(); }); await wait(200);
  const back = await topRows(B);
  ok(back.some(t => t.title === 'Website') && !back.some(t => t.title === 'Stripe keys') && !back.some(t => t.path), 'filter off: normal tree, no paths');
  ok(!(await B.evaluate(() => window.TreeFlowApp.getState().flatView)), 'Flat view setting untouched');

  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
