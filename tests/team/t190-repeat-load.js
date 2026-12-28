// A repeating task's time is for one round: the card says so, and it counts on every day it repeats.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B), ua = await uidOf(A);
  const D = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    const wd = new Date().getDay(); return { y: iso(-1), t0: iso(0), t1: iso(1), t10: iso(10), left: ((7 - wd) % 7) + 1, wd1: (wd + 1) % 7, wd }; });
  const fm = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`), ALL = '[0,1,2,3,4,5,6]';
  const set = async (code) => { await local(A, `const n = Date.now(), D = a.D, b = a.ub, me = a.ua, T = (id, x) => Object.assign({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, assigneeUid: b, dueDate: '' }, x);
    st.tasks.length = 0; st.tasks.push(T('x', { assigneeUid: null, title: 'Give me' })); ${code}`, { D, ub, ua }); await wait(350); };
  const row = (id) => A.locator(`#task-output .task-row[data-task-id="${id}"]`).first();
  const plan = () => A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); });
  const back = async () => { await A.evaluate(() => document.querySelectorAll('.pick-backdrop.open [aria-label="Close"], .modal-backdrop.open [aria-label="Close"]').forEach(b => b.click())); await wait(250); };
  const assign = async () => { await plan(); await wait(200); await row('x').locator('[data-quick="assign"]').click(); await wait(300);
    const t = await A.evaluate(() => [...document.querySelectorAll('#pick-backdrop .pick-item, #pick-backdrop button')].map(e => e.innerText.replace(/\s+/g, ' ')).find(x => /^\S+ Dev /.test(x)) || ''); await back(); return t; };
  const team = async (r) => { await A.click('#mode-team'); await wait(200); await A.click(`#team-page [data-range="${r}"]`); await wait(200); return (await A.innerText(`#team-page .wl-card[data-person="${ub}"]`)).replace(/\s+/g, ' '); };
  const loads = async (l, today, tom, week) => { const t = await assign(); ok(new RegExp(`Today ${today}\\b.*Tomorrow ${tom}\\b.*This week ${week}\\b`, 'i').test(t.replace(/🔒/g, '')), `${l}: ${today} / ${tom} / ${week} · ${t}`); return t; };

  await set(`st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 30, repeatDays: ${ALL} }));`);
  const w = await loads('every day', '30m', '30m', fm(30 * D.left)); ok(/Overall +30m/i.test(w.replace(/🔒/g, '')), 'overall counts it once');
  ok(/30m a day/.test(await row('r').innerText()), 'card: 30m a day');
  ok(/1 to go · 30m/.test(await team('today')) && /1 to go · 30m/.test(await team('tomorrow')) && (await team('week')).includes(`${D.left} to go · ${fm(30 * D.left)}`), 'Team page: today, tomorrow, this week: ' + await team('week'));
  await set(`st.tasks.push(T('r', { dueDate: D.y, estimateMin: 30, repeatDays: ${ALL} }));`);
  await loads('overdue: the missed round lands on today, once', '30m', '30m', fm(30 * D.left)); ok(/1 to go · 30m.*1 overdue/.test(await team('today')), 'one overdue');
  await set(`st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 30, repeatDays: [D.wd1] }));`);
  await loads('one weekday', '30m', '30m', D.wd ? '1h' : '30m'); ok(/30m each time/.test(await row('r').innerText()), 'card: 30m each time');
  await set(`st.tasks.push(T('r', { dueDate: D.t10, estimateMin: 30, repeatDays: ${ALL} }));`);
  await loads('starts later: nothing yet', '0m', '0m', '0m');
  await set(`st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 30, repeatDays: ${ALL}, status: 'later', laterAt: { _: n } }));`);
  await loads('put aside: nothing', '0m', '0m', '0m'); ok(!/to go/.test(await team('tomorrow')), 'nor on the Team page');
  await set(`st.tasks.push(T('r', { dueDate: D.t0, repeatDays: ${ALL} }), T('k1', { parentId: 'r', assigneeUid: null, estimateMin: 20 }), T('k2', { parentId: 'r', assigneeUid: null, estimateMin: 10, completed: true, completedAt: n, completedBy: b }));`);
  await loads('its subtasks come back too, a done one from tomorrow', '20m', '30m', fm(30 * D.left - 10));
  ok(/left of 30m a day/.test(await row('r').innerText()), 'card: left of 30m a day'); ok(/2 to go · 30m/.test(await team('tomorrow')), 'Team page tomorrow: both subtasks: ' + await team('tomorrow'));
  // Shared: each person's round; closed today it is on tomorrow's round
  await set(`st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 30, repeatDays: ${ALL}, assigneeUid: null, assigneeUids: [b, me], doneBy: { [b]: n } }));`);
  await loads('shared, done by them today', '0m', '30m', fm(30 * D.left - 30)); ok(/1 to go · 30m/.test(await team('tomorrow')), 'and to do tomorrow');
  await set(`st.tasks.push(T('r', { dueDate: D.t1, estimateMin: 30, repeatDays: ${ALL}, assigneeUid: null, assigneeUids: [b, me], doneLog: [{ at: n - 5, by: b, estMin: 30 }, { at: n, by: me, estMin: 30, prevDue: D.t0 }] }));`);
  ok(/1 to go · 30m/.test(await team('tomorrow')) && !/done/.test(await team('tomorrow')) && /1 task done/.test(await team('today')), 'shared, closed today: done today, to do tomorrow: ' + await team('tomorrow'));
  await set(`st.tasks.push(T('r', { dueDate: D.t1, estimateMin: 30, repeatDays: ${ALL}, doneLog: [{ at: n, by: b, estMin: 30, prevDue: D.t0 }] }));`);
  ok(/1 to go · 30m/.test(await team('tomorrow')) && /All done/.test(await team('today')), 'one person, closed today: to do tomorrow'); await loads('same', '0m', '30m', fm(30 * D.left - 30));
  // Giving a repeating task to someone: "+" on each day
  await set(`Object.assign(st.tasks[0], { dueDate: D.t0, estimateMin: 60, repeatDays: ${ALL} });`);
  const g = (await assign()).replace(/🔒/g, ''); ok(new RegExp(`Today \\+1h 1h.*Tomorrow \\+1h 1h.*This week \\+${fm(60 * D.left)} `, 'i').test(g), 'assigning adds each day: ' + g);
  // The calendar bars: also in a later month
  await set(`st.tasks[0].assigneeUid = b; st.tasks[0].dueDate = D.t0; st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 120, repeatDays: ${ALL} }));`);
  await plan(); await row('x').locator('[data-quick="due"]').click(); await wait(300);
  ok(/Today 2h.*Tomorrow 2h/.test((await A.innerText('#dates-backdrop .dp-load-row')).replace(/\s+/g, ' ')), 'dates box: today and tomorrow');
  for (let i = 0; i < 3; i++) await A.click('#dates-backdrop [data-nav="1"]');
  ok(await A.$$eval('#dates-backdrop .dp-day .dp-bar', e => e.length) >= 28, 'a bar under every day, months ahead'); await back();
  // Setting the time
  await set(`st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 30, repeatDays: ${ALL} }), T('m', { dueDate: D.t0, estimateMin: 30, repeatDays: [1, 3] }), T('p', { dueDate: D.t0, estimateMin: 30 }));`);
  await plan(); await row('r').locator('[data-quick="est"]').click(); await wait(200);
  let m = (await A.innerText('.est-menu')).replace(/\s+/g, ' '); ok(/Time needed each day/i.test(m) && /Repeats every day 30m a day · 3h 30m a week/.test(m), 'time box: ' + m);
  await A.fill('.est-menu .est-custom input', '10h'); ok(/10h a day · 70h a week/.test(await A.innerText('.est-menu .est-per')), 'updates while typing'); await shot(A, 't190-time');
  await A.click('.est-menu [data-min="60"]'); ok(/1h a day/.test(await row('r').innerText()) && /1h a day · 7h a week/.test(await A.innerText('#toast, .toast')), 'picked');
  await row('m').locator('[data-quick="est"]').click(); m = (await A.innerText('.est-menu')).replace(/\s+/g, ' '); ok(/each time/i.test(m) && /Repeats Mon, Wed 30m each time · 1h a week/.test(m), 'some days: ' + m); await A.keyboard.press('Escape');
  await A.evaluate(() => document.body.click()); await row('p').locator('[data-quick="est"]').click(); m = await A.innerText('.est-menu'); ok(/Estimate · 30m/i.test(m) && !/Repeats/.test(m) && /30m$/.test((await row('p').locator('[data-quick="est"]').innerText()).trim()), 'a task that does not repeat: as before ' + JSON.stringify(m));
  await A.evaluate(() => { document.body.click(); document.querySelector('#task-output .task-row[data-task-id="r"] [title="Edit task"]').click(); }); await wait(350);
  ok(/1h a day/.test(await A.innerText('#sheet-est-chip')) && await A.$eval('#sheet-est-chip .box-text', e => e.scrollWidth <= e.clientWidth + 1), 'task sheet: 1h a day, fits');
  await A.click('#sheet-est-chip'); await wait(200); ok(/1h a day · 7h a week/.test(await A.innerText('#task-sheet .est-per')), 'and in its time box'); await shot(A, 't190-sheet');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
