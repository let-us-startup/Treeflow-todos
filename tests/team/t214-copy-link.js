// Links to a task, a view and a group: copied from the app, opened by a teammate, also when signed out, deleted, private or empty.
const { chromium } = require('playwright');
const { ok, wait, until, person, gateText, local, uidOf, shot, twoPeople, done, URL: HOME, DEV } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  for (const p of [A, B]) await p.evaluate(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } }); });
  const copied = (p) => p.evaluate(() => window.__copied), toast = (p) => p.evaluate(() => { const t = document.getElementById('toast'); return t.classList.contains('show') ? t.innerText : ''; });
  // The link as it is copied, with what the test's own site needs
  const go = async (p, link) => { await p.goto(HOME + '&' + link.split('?')[1]); };
  const ready = (p) => until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000);
  const heads = (p) => p.$$eval('#task-output > .group-section, #task-output .group-section.extra-group', l => l.map(s => s.dataset.bucket + (s.querySelector('.group-body').classList.contains('collapsed') ? ' shut' : ' open')));
  const has = (p, t) => p.evaluate((t) => document.getElementById('task-output').innerText.includes(t), t);
  const state = (p) => p.evaluate(() => { const s = window.TreeFlowApp.getState(); return { view: s.activeViewId, by: s.groupByPrimary, focus: s.focusedTaskId, person: s.personFilter }; });

  await local(A, `const [me, dev, late, tom] = a; let i = 0; const T = (id, m) => st.tasks.push({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: ++i, updatedAt: 1, order: i, assigneeUids: [dev], assigneeUid: dev, ...m });
    T('Star', { prioRank: 1, dueDate: tom }); for (let n = 0; n < 12; n++) T('Late ' + n, { dueDate: late }); T('Tomorrow one', { dueDate: tom }); T('Mine only', { dueDate: tom, assigneeUids: [me], assigneeUid: me, status: 'owner-only' }); T('Parent', {}); T('Child', { parentId: 'Parent' }); T('Bye', {});`, [a, b, iso(-3), iso(1)]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.id === 'Bye')));

  // A task
  await A.evaluate(() => window.TreeFlowApp.openTask('Child')); await wait(300); await shot(A, 't214-card');
  await A.tap('#focused-root-link-btn'); await wait(100); const taskLink = await copied(A);
  ok(/^http:\/\/localhost:8765\/\?open=Child$/.test(taskLink), 'the task: ' + taskLink); ok(/Link copied.*team only/.test(await toast(A)), 'says who can open it');
  await A.tap('#btn-more'); ok(await A.innerText('#btn-copy-place') === 'Copy link to this task', 'also in the menu'); await A.evaluate(() => { window.__copied = ''; }); await A.tap('#btn-copy-place'); ok(await copied(A) === taskLink, 'the same');
  await go(B, taskLink); await ready(B); ok(await until(async () => (await state(B)).focus === 'Child'), 'a teammate lands on it'); ok(!/open=/.test(B.url()), 'once only: a refresh does not open it again');

  // A view and its groups, from the menu
  await A.evaluate(() => document.querySelector('#top-modes [data-mode="plan"]').click()); await A.evaluate(() => document.querySelector('#top-modes [data-mode="execute"]').click()); await A.evaluate(() => document.querySelector('#views-bar [data-view-id="view-timeline"]').click()); await wait(300);
  await A.tap('#btn-more'); await shot(A, 't214-more'); ok(/^Copy link to “Timeline”$/.test(await A.innerText('#btn-copy-place')), 'the view, by name'); await A.tap('#btn-copy-place'); ok(/\?view=view-timeline$/.test(await copied(A)), await copied(A));
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; window.TreeFlowApp.render(); });
  const groupLink = async (p, key) => { await p.evaluate((k) => [...document.querySelectorAll('.group-section')].find(s => s.dataset.bucket === k).querySelector('.group-menu-btn').click(), key); await wait(150); await shot(p, 't214-menu'); await p.tap('#group-copy-link'); await wait(100); return copied(p); };
  const tom = await groupLink(A, 'timeline::tomorrow'); ok(/view=view-timeline&group=timeline%3A%3Atomorrow$/.test(tom), tom);
  await go(B, tom); await ready(B); ok(await until(async () => (await heads(B)).includes('timeline::tomorrow open')), 'the group is open'); let h = await heads(B); ok(h.filter(x => / open$/.test(x)).length === 1, 'the others are closed: ' + h); ok((await state(B)).view === 'view-timeline' && !(await state(B)).focus, 'in its view, out of the task');
  ok(await B.evaluate(() => { const r = [...document.querySelectorAll('.group-section')].find(s => s.dataset.bucket === 'timeline::tomorrow').getBoundingClientRect(); return r.top >= document.getElementById('top-chrome').getBoundingClientRect().bottom - 1 && r.top < innerHeight; }), 'and its name is on the screen'); await shot(B, 't214-opened');

  // Grouped by status without saving the view: the link still leads to that status
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.groupByPrimary = 'status'; s.groupBySecondary = 'none'; s.groupExpansionInitialized = false; window.TreeFlowApp.render(); });
  const st = (await heads(A)).find(x => /^status::/.test(x)).split(' ')[0], byStatus = await groupLink(A, st); await go(B, byStatus); await ready(B);
  ok(await until(async () => (await heads(B)).includes(st + ' open')), 'a status: ' + byStatus.split('?')[1]); ok((await state(B)).by === 'status', 'grouped the same way');
  await A.evaluate(() => { window.TreeFlowApp.getState().dueFilter = ['today', 'none', 'week']; window.TreeFlowApp.render(); }); await wait(200); await A.tap('#btn-more'); await A.tap('#btn-copy-place'); ok(/without your unsaved filters/.test(await toast(A)), 'filters that are not saved: said');

  // Nothing of theirs in it: everyone's with one tap
  const none = 'x?view=view-timeline&group=timeline%3A%3Anone'; await local(A, `st.tasks.forEach(t => { if (['Parent', 'Child', 'Bye'].includes(t.id)) { t.assigneeUids = [a]; t.assigneeUid = a; } });`, a); await until(() => B.evaluate((a) => window.TreeFlowApp.getState().tasks.find(t => t.id === 'Bye').assigneeUid === a, a));
  await B.evaluate((b) => { window.TreeFlowApp.getState().personFilter = b; window.TreeFlowApp.render(); }, b); await wait(300); await B.evaluate(() => window.TreeFlowApp.openPlace('view-timeline', 'timeline::none')); ok(/None of your tasks/.test(await toast(B)), 'none of yours: ' + await toast(B)); await shot(B, 't214-none'); await B.tap('.toast-undo'); ok(await until(async () => (await heads(B)).includes('timeline::none open')) && await has(B, 'Bye'), "everyone's");
  await B.evaluate(() => window.TreeFlowApp.openPlace('view-timeline', 'timeline::later')); ok(/empty right now/.test(await toast(B)), 'empty: said');

  // A private view opens only for its owner
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(), v = { ...JSON.parse(JSON.stringify(s.views.find(v => v.id === 'view-timeline'))), id: 'secret', name: 'Secret', builtin: false, scope: 'personal' }; s.views.push(v); window.__tfTeam.onLocalSave(); window.TreeFlowApp.openPlace('secret'); });
  await A.tap('#btn-more'); await A.tap('#btn-copy-place'); ok(/Only you can open it: “Secret” is private/.test(await toast(A)), await toast(A)); const secret = await copied(A);
  await go(B, secret); await ready(B); ok(await until(async () => /deleted, or it's private/.test(await toast(B)), 12000), 'a teammate is told');

  // Deleted
  await local(A, `const i = st.tasks.findIndex(t => t.id === 'Bye'); st.trash = [...(st.trash || []), { ...st.tasks[i], trashedAt: Date.now() }]; st.tasks.splice(i, 1);`); await until(() => B.evaluate(() => !window.TreeFlowApp.getState().tasks.some(t => t.id === 'Bye')));
  await go(B, 'x?open=Bye'); await ready(B); ok(await until(async () => /That task was deleted/.test(await toast(B)), 12000), 'a deleted task: said');

  // Signed out on a new phone, and the visit starts afresh: sign in, then the group, not the starting screen
  const C = await person(browser, 'new phone'); await C.addInitScript(() => { localStorage.setItem('treeflow_team_seen', '1'); }); await go(C, tom); await until(async () => /Sign in/.test(await gateText(C))); ok(/Sign in to open this link/.test(await gateText(C)), 'signed out: why to sign in'); await shot(C, 't214-signin');
  await C.evaluate((e) => window.__tfTestSignIn(e, 'Dev Eloper'), DEV); await ready(C); ok(await until(async () => (await heads(C)).includes('timeline::tomorrow open')), 'then the group opens'); await wait(1500); h = await heads(C); ok(h.includes('timeline::tomorrow open') && h.filter(x => / open$/.test(x)).length === 1, 'and stays: ' + h); await shot(C, 't214-new-phone');
  const D = await person(browser, 'task'); await D.addInitScript(() => { localStorage.setItem('treeflow_team_seen', '1'); }); await go(D, taskLink); await until(async () => /Sign in/.test(await gateText(D))); await D.evaluate((e) => window.__tfTestSignIn(e, 'Dev Eloper'), DEV); await ready(D); await until(async () => (await state(D)).focus === 'Child'); await wait(1500); ok((await state(D)).focus === 'Child', 'a task too');
  ok(!C.errs.length && !D.errs.length, 'no errors ' + JSON.stringify([C.errs, D.errs])); done(A, B);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
