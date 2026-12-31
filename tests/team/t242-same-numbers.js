// "Today" is overdue and today's tasks, everywhere: the Team tab, both people lists, the morning notification, the milestones and Reports say the same.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ub = await uidOf(B), ua = await uidOf(A);
  const D = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }; return { y: iso(-1), t: iso(0), n: iso(1), far: iso(20), week: iso(-((new Date().getDay() + 6) % 7)) }; });
  await local(A, `const n = Date.now(), D = a.D, b = a.ub, me = a.ua, ALL = [0,1,2,3,4,5,6]; let i = 0;
    const T = (id, x) => st.tasks.push(Object.assign({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: ++i, updatedAt: 1, order: i, assigneeUid: b, dueDate: '', estimateMin: 60 }, x));
    T('Late', { dueDate: D.y, estimateMin: 45 }); T('Today', { dueDate: D.t }); T('No time', { dueDate: D.t, estimateMin: null }); T('Tomorrow', { dueDate: D.n }); T('Far', { dueDate: D.far }); T('Undated');
    T('Several days', { startDate: D.y, dueDate: D.n }); T('Planned', { plannedWeek: D.week }); T('Put aside', { dueDate: D.t, status: 'later', laterAt: { _: n } });
    T('Goal', { dueDate: D.y, estimateMin: 600 }); T('Goal part', { parentId: 'Goal', assigneeUid: null, estimateMin: 30 }); T('Goal part 2', { parentId: 'Goal', assigneeUid: me, dueDate: D.t, estimateMin: 15 });
    T('Daily late', { dueDate: D.y, repeatDays: ALL, estimateMin: 10 }); T('Daily done', { dueDate: D.n, repeatDays: ALL, estimateMin: 20, doneLog: [{ at: n, by: b, estMin: 20, prevDue: D.t }] });
    T('Both', { dueDate: D.t, assigneeUid: null, assigneeUids: [b, me], doneBy: { [me]: n } }); T('Late, done', { dueDate: D.y, completed: true, completedAt: n, completedBy: b }); T('Undated, done', { completed: true, completedAt: n, completedBy: b });`, { D, ub, ua });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 17));
  const flat = (t) => t.replace(/\s+/g, ' '), shut = () => A.evaluate(() => document.querySelectorAll('.modal-backdrop.open [aria-label="Close"]').forEach(b => b.click()));
  // The Team tab
  const team = async (uid, r) => { await A.click('#mode-team'); await wait(150); await A.click(`#team-page [data-range="${r}"]`); await wait(200); return flat(await A.innerText(`#team-page .wl-card[data-person="${uid}"]`)); };
  const left = (t) => { const m = t.match(/(\d+) to go(?: · ((?:\d+h ?)?(?:\d+m)?))?/) || []; return { n: Number(m[1] || 0), h: (m[2] || '0m').trim(), late: Number((t.match(/(\d+) overdue/) || [])[1] || 0) }; };
  const T = {}; for (const u of [ub, ua]) T[u] = { today: left(await team(u, 'today')), tomorrow: left(await team(u, 'tomorrow')), week: left(await team(u, 'week')) };
  ok(JSON.stringify(T[ub].today) === JSON.stringify({ n: 7, h: '3h 55m', late: 3 }), "Dev: overdue and today's only: " + JSON.stringify(T[ub].today));
  ok(JSON.stringify(T[ua].today) === JSON.stringify({ n: 1, h: '15m', late: 0 }), 'Olivia: ' + JSON.stringify(T[ua].today));
  // Both people lists
  const list = async (where) => { for (const u of [ub, ua]) {
    const [sub, seg] = await A.evaluate((name) => { const e = [...document.querySelectorAll('#pick-backdrop .pick-main')].find(x => x.querySelector('.pick-name').textContent.startsWith(name) && x.querySelector('.sg')); return [e.querySelector('.pick-sub').textContent, Object.fromEntries([...e.querySelectorAll('.sg')].map(g => [g.querySelector('.sg-l').firstChild.textContent.trim(), g.querySelector('.sg-v b').textContent + '|' + ((g.querySelector('.sg-n') || {}).textContent || '')]))]; }, u === ub ? 'Dev' : 'Olivia');
    const t = T[u].today; ok(sub === `${t.n} to go today${t.late ? ` · ${t.late} overdue` : ''}`, `${where}: ${sub}`);
    ok(seg.Today.split('|')[0] === t.h && seg.Tomorrow.split('|')[0] === T[u].tomorrow.h && seg['This week'].split('|')[0] === T[u].week.h, `${where}: hours as in the Team tab: ` + JSON.stringify([seg, T[u]]));
    if (u === ub) ok(seg.Today.split('|')[1] === '1h 25m overdue', 'overdue time: ' + seg.Today);
  } };
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); }); await wait(250);
  await A.click('#person-filter-chip'); await wait(250); await list('Show tasks for'); await shot(A, 't242-people'); await shut(); await wait(200);
  await A.locator('#task-output .task-row[data-task-id="Undated"] [data-quick="assign"]').first().click(); await wait(250);
  await A.evaluate(() => document.querySelectorAll('#pick-backdrop .sg-add').forEach(e => e.remove())); await list('Assign'); await shot(A, 't242-assign'); await shut(); await wait(200);
  // The morning notification and the milestones
  const mins = (h) => (Number((h.match(/(\d+)h/) || [])[1] || 0)) * 60 + Number((h.match(/(\d+)m/) || [])[1] || 0);
  for (const u of [ub, ua]) { const p = await A.evaluate(([u, d]) => window.TreeFlowApp.dayPlan(14)[u][d], [u, D.t]), t = T[u].today; ok(p.n === t.n && p.late === t.late && p.min === mins(t.h), 'morning: ' + JSON.stringify(p)); }
  const far = await A.evaluate(([u, d]) => window.TreeFlowApp.dayPlan(14)[u][d], [ub, D.n]); ok(far.n === 9 && far.late === 6, 'tomorrow morning, if nothing gets done: ' + JSON.stringify(far));
  ok(await A.evaluate((u) => JSON.stringify(window.TreeFlowApp.daySoFar(u)), ub) === '{"done":2,"left":7}', 'milestones: an overdue one finished today counts, an undated one does not');
  // Reports
  await A.click('#btn-more'); await wait(150); await A.click('#team-menu-items [data-team="reports"]'); await wait(300);
  const rep = await A.$$eval('#reports-backdrop .wl-card', e => e.map(x => x.textContent.replace(/\s+/g, ' '))); ok(/3 overdue now/.test(rep.find(x => /Dev/.test(x))) && !/overdue/.test(rep.find(x => /Olivia/.test(x))), 'Reports: ' + rep.join(' | ').slice(0, 300));
  await shut();
  // Nothing for today
  await local(A, `st.tasks.forEach(t => { if (t.id !== 'Undated') { t.completed = true; t.completedAt = 1; } });`); await wait(300); await A.click('#person-filter-chip'); await wait(250);
  ok(await A.$$eval('#pick-backdrop .pick-sub', e => e.filter(x => x.textContent === 'Nothing to do today').length) === 2, 'nothing: says so');
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
