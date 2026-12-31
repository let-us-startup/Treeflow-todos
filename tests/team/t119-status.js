// Statuses on the team site: per person on shared tasks, the list is the team's (owner edits, members can't).
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const row = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}"))`;
const task = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(x => x.id === id), id);
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now();
    st.tasks.push(
      { id: 'S', title: 'Design review', parentId: null, completed: false, tagIds: [], createdAt: n, assigneeUids: [a.ua, a.ub], assigneeUid: null },
      { id: 'S1', title: 'Collect notes', parentId: 'S', completed: false, tagIds: [], createdAt: n + 1 },
      { id: 'M', title: 'Solo task', parentId: null, completed: false, tagIds: [], createdAt: n + 2, assigneeUid: a.ub });`, { ua, ub });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 3);
  await wait(500);

  // 1. Dev sets their own status on the shared task: only theirs changes
  await B.tap(`${row('Design review')} [title*="Edit"]`); await wait(250);
  await B.tap('#sheet-status-chip'); await wait(150);
  await B.tap('#pick-backdrop .pick-item:has-text("In review")'); await wait(150);
  await B.tap('#btn-save-task'); await wait(400); ok(await B.isVisible('#subs-backdrop.open'), 'its subtask is asked about first'); await B.tap('#subs-backdrop [aria-label="Close"]');
  await local(B, "const t = st.tasks.find(t => t.id === 'S'); t.statusBy = { [a]: 'review' }; t.statusDoneAt = { [a]: Date.now() };", ub); await wait(300); // one from before
  let s = await task(B, 'S');
  ok(s.statusBy && s.statusBy[ub] === 'review' && !s.statusBy[ua] && !s.status, 'dev: their own status only');
  ok(/In review/.test(await B.textContent(`${row('Design review')} .status-chip`)), 'dev sees ● In review');
  ok(await until(async () => { const x = await task(A, 'S'); return x && x.statusBy && x.statusBy[ub] === 'review'; }), 'reaches the owner');
  await wait(300);
  ok((await A.textContent(`${row('Design review')} .status-chip`)) === 'Open', "owner's own status is still Open");

  // 2. Subtask has its own status
  ok(!(await task(B, 'S1')).status && !(await task(B, 'S1')).statusBy, 'subtask untouched');

  // 3. Owner filtered to the dev sees the dev's status; Who's where lists both
  await A.evaluate((u) => { window.TreeFlowApp.getState().personFilter = u; window.TreeFlowApp.render(); }, ub); await wait(300);
  ok(/In review/.test(await A.textContent(`${row('Design review')} .status-chip`)), "owner, on dev's list: ● In review");
  await A.tap(`${row('Design review')} .status-chip`); await wait(200);
  ok(/Who's where/.test(await A.textContent('#pick-backdrop .modal-title')), "Who's where? opens");
  const subs = await A.$$eval('#pick-backdrop .pick-item .pick-sub', els => els.map(e => e.textContent));
  ok(subs.some(x => /In review/.test(x)) && subs.some(x => /Open/.test(x)), "each person's status: " + subs.join(' / '));
  await shot(A, 'status-who-where');
  // Owner sets the dev to Closed → done for the dev only
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150);
  await A.tap('#pick-backdrop .pick-item:has-text("Closed")'); await wait(300);
  s = await task(A, 'S');
  ok(s.doneBy && s.doneBy[ub] && !s.completed, 'Closed for dev = done for dev; task still open overall');
  // Back to Planning: unticks the dev
  await A.evaluate(() => { const st = window.TreeFlowApp.getState(); st.showCompleted = true; st.showHiddenParents = true; window.TreeFlowApp.render(); }); await wait(300);
  await A.tap(`${row('Design review')} .task-checkbox`).catch(() => {}); await wait(200);
  if (await A.isVisible('#pick-backdrop.open')) {
    await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150);
    await A.tap('#pick-backdrop .pick-item:has-text("Planning")'); await wait(300);
  }
  s = await task(A, 'S');
  ok(!(s.doneBy && s.doneBy[ub]) && s.statusBy[ub] === 'planning', 'Planning unticks the dev');
  await A.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await wait(200);

  // 4. Owner edits the list: it reaches the dev
  await local(A, `st.statusList = [{ id: 'open', name: 'Open', color: '#94a3b8' }, { id: 'planning', name: 'Design', color: '#3b82f6' }, { id: 'review', name: 'In review', color: '#8b5cf6' }, { id: 'closed', name: 'Shipped', color: '#10b981' }];`);
  ok(await until(async () => (await B.evaluate(() => (window.TreeFlowApp.getState().statusList || []).map(s => s.name).join(','))) === 'Open,Design,In review,Shipped'), "owner's list reaches the dev");

  // 5. The dev can't edit it
  await B.tap('#btn-more'); await wait(150);
  await B.tap('#btn-manage-statuses'); await wait(200);
  ok(/Only the team owner/.test(await B.textContent('#pick-backdrop')) && await B.isDisabled('#pick-backdrop .st-name >> nth=0'), 'dev: editor is read-only');
  await B.tap('#pick-backdrop .pick-link'); await wait(150);
  await local(B, `st.statusList = [{ id: 'open', name: 'Hacked', color: '#000' }, { id: 'closed', name: 'Closed', color: '#10b981' }];`);
  ok(await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().statusList.map(s => s.name).join(','))) === 'Open,Design,In review,Shipped'), "dev's change is put back");

  // 6. Solo task: a plain status field
  await B.tap(`${row('Solo task')} [title*="Edit"]`); await wait(250);
  await B.tap('#sheet-status-chip'); await wait(150);
  await B.tap('#pick-backdrop .pick-item:has-text("Design")'); await wait(150);
  await B.tap('#btn-save-task'); await wait(300);
  ok(await until(async () => ((await task(A, 'M')) || {}).status === 'planning'), 'solo task status syncs');

  // Overall hours in the people pickers: owner only (with 🔒); teammates see Today / Tomorrow / This week
  const labels = (pg) => pg.$$eval('#pick-backdrop .pick-item:nth-child(2) .sg-l', els => els.map(e => e.textContent.trim()).join(','));
  await A.tap('#person-filter-chip'); await wait(250);
  ok(/^Overall ?🔒,Today,Tomorrow,This week/.test(await labels(A)), 'owner sees Overall 🔒: ' + await labels(A));
  await A.tap('#pick-backdrop .icon-btn'); await wait(150);
  await B.tap('#person-filter-chip'); await wait(250);
  ok(await labels(B) === 'Today,Tomorrow,This week', 'teammate: no Overall: ' + await labels(B));
  await shot(B, 'member-picker-no-overall');
  await B.tap('#pick-backdrop .icon-btn'); await wait(150);
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
