// Above every list in Execute: today's total, for everyone. The total of all days is only the owner's (🔒), until they show it to the team.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B);
  const D = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); }; return { y: iso(-1), t: iso(0), n: iso(1), n3: iso(3), far: iso(20) }; });
  await local(A, `const n = Date.now(), D = a.D; let i = 0;
    const T = (id, x) => st.tasks.push(Object.assign({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: ++i, updatedAt: 1, order: i, assigneeUid: a.ub, dueDate: '', estimateMin: 60 }, x));
    T('Late', { dueDate: D.y, estimateMin: 45 }); T('Today one', { dueDate: D.t, estimateMin: 30 }); T('Four days', { startDate: D.t, dueDate: D.n3, estimateMin: 80 }); T('Tomorrow one', { dueDate: D.n }); T('Far', { dueDate: D.far, estimateMin: 1200 }); T('Undated');
    T('Undated parent', { estimateMin: null }); T('Sub today', { parentId: 'Undated parent', dueDate: D.t, estimateMin: 15 }); T('Sub later', { parentId: 'Undated parent', dueDate: D.far, estimateMin: 10 });
    T('Owner late', { dueDate: D.y, assigneeUid: a.ua }); T('Owner far', { dueDate: D.far, assigneeUid: a.ua });
    const v = (id, x) => st.views.push(Object.assign({ id, name: id, builtin: false, scope: 'team', groupByPrimary: 'none', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: true, flatView: true, selectedTagIds: [], dueFilter: [], statusFilter: [], hiddenGroups: [], groupHides: [], groupOpts: [], extraGroups: [] }, x));
    v('Everything'); v('By status', { groupByPrimary: 'status' }); v('Days', { groupByPrimary: 'timeline' }); v('Only today', { dueFilter: ['today'] }); v('No subs', { includeSubtasks: false });`, { D, ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().views.some(v => v.name === 'No subs') && window.TreeFlowApp.getState().tasks.length === 11), 9000);
  const flat = (t) => t.replace(/\s+/g, ' ').trim(), total = async (p) => flat(await p.evaluate(() => [...document.querySelectorAll('#view-total .view-total-n')].map(x => x.textContent).join(' ')));
  const open = async (p, id, u) => { await p.click('#mode-execute'); await wait(150); await p.evaluate((n) => [...document.querySelectorAll('#views-bar .view-chip')].find(x => x.textContent.includes(n)).click(), id); await wait(250); await p.evaluate((u) => { window.TreeFlowApp.getState().personFilter = u; window.TreeFlowApp.render(); }, u); await wait(200); };
  // B's day: Late 45, Today one 30, Four days 20, Sub today 15
  await B.click('#mode-team'); await wait(200); const card = flat(await B.innerText(`#team-page .wl-card[data-person="${ub}"]`)); ok(/4 to go · 1h 50m/.test(card), 'Team tab: ' + card);
  for (const v of ['Everything', 'By status', 'Days', 'Only today']) { await open(B, v, ub); ok(await total(B) === 'Today: 4 tasks · 1h 50m left', `teammate, ${v}: only today's, the same: ` + await total(B)); }
  await open(B, 'No subs', ub); ok(/· 1h 50m left$/.test(await total(B)), 'subtasks not listed: their time is still there: ' + await total(B));
  await open(B, 'Everything', ub); ok(!/🔒|All days/.test(await B.innerText('.context-toolbar')) && !/All days|8 tasks/.test(await B.getAttribute('#view-total', 'aria-label')), 'nothing about all days'); await shot(B, 't263-member');
  await B.tap('#view-total'); await wait(250); let box = flat(await B.innerText('#pick-backdrop')); await shot(B, 't263-member-box');
  ok(/Today: 4 tasks · 1h 50m left/.test(box) && !/All days|other days \d|No date \d/i.test(box) && !(await B.locator('#pick-backdrop input, #pick-backdrop [data-days]').count()) && /Tasks for other days or without a date aren't in it/.test(await B.textContent('.why-rules')), 'the box explains today, and gives no other number: ' + box.slice(0, 200)); await B.click('#pick-backdrop .icon-btn');
  // The owner: both, with 🔒 on all days
  for (const v of ['Everything', 'By status']) { await open(A, v, ub); ok(/^Today: 4 tasks · 1h 50m All days: 8 tasks · .*🔒$/.test(await total(A)), `owner, ${v}: both: ` + await total(A)); }
  await shot(A, 't263-owner'); await open(A, 'Only today', ub); ok(await total(A) === 'Today: 4 tasks · 1h 50m left', 'the same twice: once: ' + await total(A));
  await open(A, 'Everything', null); ok(/^Today: 5 tasks · 2h 50m All days: 10 tasks/.test(await total(A)), 'Everyone: ' + await total(A)); await open(A, 'Everything', ub);
  await A.tap('#view-total'); await wait(250); ok(/Today: 4 tasks/.test(await A.innerText('.total-info')) && await A.locator('[data-days].on').innerText() === 'Today', 'the box opens with today'); await shot(A, 't263-owner-box');
  await A.tap('[data-days="all"]'); await wait(200); ok(/All days: 8 tasks/.test(await A.innerText('.total-info')) && /🔒/.test(await A.innerText('[data-days="all"]')), 'and has all days, with 🔒'); await shot(A, 't263-owner-all');
  // A group left out is in neither
  await A.click('#pick-backdrop .icon-btn'); await open(A, 'Days', ub); await A.tap('#view-total-set'); await wait(200); await A.locator('#pick-backdrop .group-switch', { hasText: /^\s*Overdue/ }).click(); await wait(250); ok(/^Today: 3 tasks · 1h 5m All days: 7 tasks/.test(await total(A)), 'Overdue left out: of both: ' + await total(A));
  await A.locator('#pick-backdrop .group-switch', { hasText: /^\s*Overdue/ }).click(); await wait(200);
  // The switch
  ok(!(await A.isChecked('#all-days-for-team')), 'off at first'); await shot(A, 't263-switch'); await A.locator('.group-switch:has(#all-days-for-team)').click();
  ok(await until(async () => !/🔒/.test(await total(A))) && await until(async () => /^Today: 4 tasks · 1h 50m All days: 8 tasks/.test(await total(B))), 'on: the team sees it, no 🔒: ' + await total(B)); await shot(B, 't263-member-both');
  await A.locator('.group-switch:has(#all-days-for-team)').click(); ok(await until(async () => !/All days/.test(await total(B))) && await until(async () => /🔒/.test(await total(A))), 'off again: gone for the team'); await A.click('#pick-backdrop .icon-btn');
  // Narrow, large numbers, and a computer
  await open(A, 'Everything', ub);
  const fits = () => A.evaluate(() => { const vis = ['person-filter-chip', 'view-total', 'view-total-set', 'btn-done-toggle', 'btn-expand-collapse-all'].map(i => document.getElementById(i)).filter(e => e.offsetWidth).map(e => { const r = e.getBoundingClientRect(), end = Math.max(r.right, ...[...e.querySelectorAll('span:not(.only-me)')].map(x => x.getBoundingClientRect().right)); return [e.id, Math.round(r.left), Math.round(end), Math.round(r.top + r.height / 2), Math.round(r.height)]; }); return { ok: vis.every((v, i) => (!i || (vis[i - 1][2] <= v[1] + 1 && Math.abs(vis[i - 1][3] - v[3]) < 5)) && v[2] <= innerWidth), vis: JSON.stringify(vis), wide: document.documentElement.scrollWidth <= innerWidth }; });
  await A.evaluate(() => { window.TreeFlowApp.getState().tasks.forEach(t => { if (t.id === 'Far') t.estimateMin = 60 * 238 + 45; if (t.id === 'Late') t.estimateMin = 60 * 21 + 48; }); window.TreeFlowApp.render(); });
  for (const w of [390, 360, 320, 1280]) { await A.setViewportSize({ width: w, height: 780 }); await wait(200); const f = await fits(); ok(f.ok && f.wide, `one row, ${w} wide: ${f.vis}`); await shot(A, 't263-w' + w); }
  await browser.close(); done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
