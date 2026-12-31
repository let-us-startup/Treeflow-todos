// Group by Status on the team site: a card sits in the group its status chip shows, whoever's tasks they are.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, lettingFilter, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now(), T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n, assigneeUid: null }, x);
    st.statusList = [{ id: 'open', name: 'Open', color: '#94a3b8' }, { id: 'planning', name: 'Planning', color: '#3b82f6' }, { id: 'st_d', name: 'Doing', color: '#ef4444' }, { id: 'review', name: 'In review', color: '#8b5cf6' }, { id: 'closed', name: 'Closed', color: '#10b981' }];
    st.tasks.push(T('mine', 'Mine'), T('devs', 'Devs', { assigneeUid: a.ub }), T('both', 'Both of us', { assigneeUids: [a.ua, a.ub] }),
      T('others', 'Dev and Third', { assigneeUids: [a.ub, 'third-person'] }), T('par', 'Shared parent', { assigneeUids: [a.ub, 'third-person'] }), T('kid', 'Kid of shared', { parentId: 'par' }),
      T('doing', 'Doing it'));`, { ua, ub });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 7);
  await A.evaluate(() => window.TreeFlowApp.render()); await wait(300);
  const viaCard = async (id, name, person) => {
    await A.locator(`#task-output .task-row[data-task-id="${id}"] .task-checkbox`).first().tap(); await wait(200);
    if (person && /Who/.test(await A.textContent('#pick-backdrop .modal-title'))) { await A.tap(`#pick-backdrop .pick-item:has-text("${person}")`); await wait(200); }
    await A.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await wait(350);
  };
  await viaCard('mine', 'Planning'); await viaCard('devs', 'Planning'); await viaCard('both', 'Planning'); await viaCard('doing', 'Doing');
  await viaCard('others', 'Planning', 'Dev Eloper');
  await viaCard('par', 'Planning', 'Dev Eloper'); await viaCard('kid', 'Planning', 'Dev Eloper');
  const look = (p) => p.evaluate(() => {
    const g = {}; document.querySelectorAll('#task-output > .group-section').forEach(s => { const n = s.querySelector('.group-header-left').textContent.trim(); s.querySelectorAll('.task-row').forEach(r => { const c = r.querySelector('.status-chip'); g[r.dataset.taskId] = n + ' / chip ' + (c ? c.textContent.trim() : '-'); }); });
    return g; });
  const byStatus = async (p) => { await p.tap('#mode-execute'); await wait(300); await p.tap('#btn-toggle-drawer'); await wait(200); await p.selectOption('#group-by-primary', 'status'); await wait(200); await p.tap('#btn-x-drawer'); await wait(300); };
  await byStatus(A);
  let g = await look(A); 
  for (const id of ['mine', 'devs', 'both', 'others', 'par', 'kid']) ok(/^Planning \/ chip Planning/.test(g[id] || ''), `owner: ${id} in Planning, chip agrees: ${g[id]}`);
  ok(/^Doing/.test(g.doing || ''), 'Doing group too');
  await shot(A, 'group-by-status-team');
  // Hiding Open leaves them where they are; the status filter and search find them too
  const ids = () => A.$$eval('#task-output .task-row', e => [...new Set(e.map(x => x.dataset.taskId))].sort().join());
  await A.evaluate(() => { window.TreeFlowApp.getState().hiddenGroups = [{ spec: 'status', key: 'status::open', label: 'Open' }]; window.TreeFlowApp.render(); }); await wait(200);
  g = await look(A);
  ok(['others', 'par', 'kid'].every(id => /^Planning/.test(g[id] || '')), 'Open hidden: the Planning ones stay');
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.hiddenGroups = []; s.groupByPrimary = 'none'; s.statusFilter = ['planning']; window.TreeFlowApp.render(); }); await wait(200);
  ok(/kid/.test(await ids()) && /others/.test(await ids()) && !/doing/.test(await ids()), 'status filter Planning finds them: ' + await ids());
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.statusFilter = []; s.searchQuery = 'planning'; window.TreeFlowApp.render(); }); await wait(200);
  ok(/kid/.test(await ids()) && /others/.test(await ids()), 'search by status finds them: ' + await ids());
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
