// Phase 2: assigning, workload, person filter and per-person priority.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, uidOf, shot, twoPeople, done } = require('./helpers');
const visible = (p) => p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()));
const task = (p, title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
const row = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}"))`;

(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  const today = await A.evaluate(() => new Date().toISOString().slice(0, 10));
  const plus = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  await local(A, `const n = Date.now();
    st.tasks.push(
      { id: 'P', title: 'Payments', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '' },
      { id: 'S1', title: 'Stripe keys', parentId: 'P', completed: false, tagIds: [], createdAt: n + 1, dueDate: a.today, estimateMin: 60 },
      { id: 'S2', title: 'Refunds', parentId: 'P', completed: false, tagIds: [], createdAt: n + 2, dueDate: a.later, estimateMin: 120 },
      { id: 'Q', title: 'Logo', parentId: null, completed: false, tagIds: [], createdAt: n + 3, dueDate: '', estimateMin: 30 },
      { id: 'R', title: 'Release', parentId: null, completed: false, tagIds: [], createdAt: n + 4, dueDate: a.tomorrow, estimateMin: 90, prioRank: 2 });
    st.tasks.find(t => t.id === 'S1').prioRank = 1;`, { today, later: plus(10), tomorrow: plus(1) });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 5);

  // 1. Row chip → picker with workload → assign the parent to the developer
  ok(await A.isVisible(`${row('Payments')} [data-quick="assign"]`), 'owner sees an Assign chip on rows');
  await A.tap(`${row('Payments')} [data-quick="assign"]`); await wait(250);
  const pickText = await A.innerText('#pick-backdrop .pick-body');
  ok(/Olivia Owner \(you\)/.test(pickText) && /Dev Eloper/.test(pickText) && /Nobody/.test(pickText), 'picker lists both people and Nobody');
  const segsIn = (pg, sel) => pg.evaluate((sel) => [...document.querySelectorAll(sel)].map(el => Object.fromEntries([...el.querySelectorAll('.sg')].map(g => { const k = g.querySelector('.sg-l').firstChild.textContent.trim(), q = (c) => (g.querySelector(c) ? g.querySelector(c).textContent.trim() : ''); return [k, [k, q('.sg-v'), q('.sg-add'), q('.sg-n')].filter(Boolean).join(' ')]; }))), sel);
  const pk = await segsIn(A, '#pick-backdrop .pick-item');
  ok(pk.length >= 2 && pk[0].Overall && pk[0].Today && pk[0].Tomorrow && pk[0]['This week'], 'picker shows Overall, Today, Tomorrow, This week');
  ok(/\+3h/.test(pk[1].Overall) && !/\+/.test(pk[1].Today + pk[1].Tomorrow + pk[1]['This week']), 'undated task (3h from subtasks) adds to Overall only: ' + JSON.stringify(pk[1]));
  ok(/of 6h/.test(pk[1].Today) && /of 30h/.test(pk[1]['This week']), 'day line is a fifth of weekly hours');
  await shot(A, 'team-assign-picker');
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(200);
  await A.tap('#pick-backdrop .pick-link'); await wait(200); // Done
  ok((await task(A, 'Payments')).assigneeUid === ub, 'parent assigned to developer');
  ok(await until(async () => (await task(B, 'Payments')).assigneeUid === ub), 'developer receives the assignment');
  ok(await until(async () => /Me/.test(await B.innerText(`${row('Payments')} .assign-chip`))), 'developer\'s row says "Me"');
  ok(await B.evaluate(() => [...document.querySelectorAll('#task-output .task-row')].filter(r => /Stripe keys|Refunds/.test(r.textContent)).every(r => r.querySelector('.assign-chip.inherited'))), 'subtasks follow the parent (dashed chip)');
  ok(/Dev/.test(await A.innerText(`${row('Payments')} .assign-chip`)), 'owner\'s row shows the developer\'s initials and name');
  await shot(A, 'team-assign-rows');

  // 2. Workload numbers
  const wl = await A.evaluate(() => { const w = window.TreeFlowApp; return null; });
  await A.click('#btn-more'); await wait(150);
  await A.click('#team-menu-items [data-team="workload"]'); await wait(250); // the menu item opens the Team tab
  ok(await A.isVisible('#team-page .wl-card') && /active/.test(await A.getAttribute('#mode-team', 'class')), '⋯ → Workload opens the Team tab');
  const cardText = (uid) => A.innerText(`#team-page .wl-card[data-person="${uid}"]`).catch(() => '');
  await A.click('#team-page [data-range="today"]'); await wait(200);
  let dv = await cardText(ub);
  ok(/Ready to start/.test(dv) && !/done/.test(dv) && /1 to go · 1h/.test(dv), 'today: developer has Stripe keys, 1h ' + JSON.stringify(dv));
  ok(!(await A.$(`#team-page .wl-card[data-person="__none"]`)), 'nobody card hidden when nothing is due today');
  await A.click('#team-page [data-range="tomorrow"]'); await wait(200);
  const nb = await cardText('__none');
  ok(/1 task not assigned/.test(nb) && /1h 30m of work/.test(nb), 'tomorrow: Release unassigned, 1h 30m ' + JSON.stringify(nb));
  await shot(A, 'team-workload');
  await A.click('#team-page [data-range="today"]'); await wait(200);
  await A.click('#mode-plan'); await wait(150);
  // Subtasks first: a guess on the parent doesn't count, and each subtask's hours go to its own person
  await local(A, `st.tasks.find(t => t.id === 'P').estimateMin = 30; st.tasks.find(t => t.id === 'S2').assigneeUid = a;`, ua);
  await A.click('#mode-team'); await wait(250);
  dv = await cardText(ub); const ow = await cardText(ua);
  ok(/1 to go · 1h/.test(dv) && /Nothing due/.test(ow), 'parent guess ignored today; Refunds (later) not in today ' + JSON.stringify([dv, ow]));
  // Tapping a card shows that person's tasks in Execute
  await A.click(`#team-page .wl-card[data-person="${ub}"]`); await wait(300);
  ok(await A.evaluate(() => window.TreeFlowApp.getState().personFilter) === ub && /active|on/.test(await A.getAttribute('#mode-execute', 'class')), 'tap card → Execute filtered to the developer');
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; });
  await A.click('#top-modes [data-mode="plan"]'); await wait(200);
  // Dated task in the picker: Release (1h 30m, due tomorrow) adds to Overall, Tomorrow and (unless today is Sunday) This week, not Today
  await A.tap(`${row('Release')} [data-quick="assign"]`); await wait(250);
  const pr = (await segsIn(A, '#pick-backdrop .pick-item'))[1];
  ok(/\+1h 30m/.test(pr.Overall) && /\+1h 30m/.test(pr.Tomorrow) && !/\+/.test(pr.Today), 'due-tomorrow task adds to Tomorrow, not Today ' + JSON.stringify(pr));
  await shot(A, 'team-assign-picker-dated');
  await A.click('#pick-backdrop .icon-btn'); await wait(150);
  await local(A, `st.tasks.find(t => t.id === 'P').estimateMin = null; st.tasks.find(t => t.id === 'S2').assigneeUid = null;`);

  // 3. Person filter + per-person priority on the developer's phone
  ok(await B.isVisible('#person-filter-chip'), 'person filter chip shows');
  await B.tap('#person-filter-chip'); await wait(200);
  await B.tap('#pick-backdrop .pick-item:has-text("Mine")'); await wait(250);
  const vis = await visible(B);
  ok(vis.includes('Payments') && vis.includes('Stripe keys') && vis.includes('Refunds') && !vis.includes('Logo') && !vis.includes('Release'), 'Mine shows only the developer\'s tasks: ' + vis.join(', '));
  ok(/Mine/.test(await B.innerText('#person-filter-chip')), 'chip reads "Mine"');
  ok(await B.evaluate(() => { const r = [...document.querySelectorAll('#task-output .task-row')].find(r => /Stripe keys/.test(r.textContent)); return r && /Do now/.test(r.textContent); }), 'developer\'s priority #1 is their own task');
  await shot(B, 'team-mine');
  await A.evaluate(() => { window.TreeFlowApp.getState().personFilter = '__none'; window.TreeFlowApp.render(); });
  const visNone = await visible(A);
  ok(visNone.includes('Logo') && visNone.includes('Release') && !visNone.includes('Payments'), 'Nobody\'s filter shows unassigned tasks');
  ok(await A.evaluate(() => { const r = [...document.querySelectorAll('#task-output .task-row')].find(r => /Release/.test(r.textContent)); return r && !!r.querySelector('.prio-badge') && !/Do now/.test(r.textContent); }), 'Release (due tomorrow) has its ★ but waits for its day');
  await A.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); });

  // 4. New task while filtered to Mine is the developer's
  await B.tap('#fab-add-task'); await wait(200);
  ok(/Me/.test(await B.innerText('#sheet-assign-chip')), 'sheet starts with "Me" in the Mine list');
  await B.fill('#task-title-input', 'Write tests'); await B.tap('#btn-save-task'); await wait(300);
  await B.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open')));
  ok(await until(async () => { const t = await task(A, 'Write tests'); return t && t.assigneeUid === ub; }), 'new task saved as the developer\'s');

  // 5. What a developer may assign
  await local(B, `st.tasks.find(t => t.id === 'Q').assigneeUid = a;`, ub);
  ok(await until(async () => (await task(A, 'Logo')).assigneeUid === ub), 'developer can take an unassigned task');
  await local(B, `st.tasks.find(t => t.id === 'R').assigneeUid = a;`, ua);
  ok((await task(B, 'Release')).assigneeUid == null, 'app undoes developer assigning to someone else');
  ok(/permission-denied/.test(await direct(B, `await f.updateDoc(f.doc(T.teamRef, 'tasks', 'R'), { assigneeUid: '${ua}' });`)), 'rules: developer cannot assign to others');
  ok(/permission-denied/.test(await direct(B, `await f.setDoc(f.doc(T.teamRef, 'tasks', 'x1'), { title: 'x', createdBy: '${ub}', assigneeUid: '${ua}' });`)), 'rules: developer cannot create a task for someone else');
  ok(await direct(B, `await f.updateDoc(f.doc(T.teamRef, 'tasks', 'Q'), { assigneeUid: null });`) === 'allowed', 'rules: developer can hand back their own task');
  await B.evaluate(() => { const st = window.TreeFlowApp.getState(); st.personFilter = null; window.TreeFlowApp.render(); });
  await wait(300);
  await B.tap(`${row('Release')} [data-quick="assign"]`); await wait(200);
  ok(await B.evaluate(() => [...document.querySelectorAll('#pick-backdrop .pick-item')].find(b => /Olivia/.test(b.textContent)).disabled), 'picker greys out other people for the developer');
  await B.evaluate(() => document.querySelector('#pick-backdrop .icon-btn').click());
  // Owner turns on "Members can assign tasks to anyone"
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devAssign': true }));
  await until(() => B.evaluate(() => window.__tfTeam.perm('devAssign')));
  ok(await direct(B, `await f.updateDoc(f.doc(T.teamRef, 'tasks', 'R'), { assigneeUid: '${ua}' });`) === 'allowed', 'rules: with the permission on, developer can assign to others');

  // 6. Sheet assign chip (owner edits a task and picks a person)
  await A.tap(`${row('Logo')} .row-edit-action`); await wait(250);
  ok(/Add/.test(await A.innerText('#sheet-assign-chip')), 'sheet shows Assign for a task with nobody');
  await A.tap('#sheet-assign-chip'); await wait(200);
  await A.tap('#pick-backdrop .pick-item:has-text("Olivia Owner")'); await wait(150);
  await A.tap('#pick-backdrop .pick-link'); await wait(150); // Done
  ok(/Me/.test(await A.innerText('#sheet-assign-chip')), 'sheet chip updates to "Me"');
  await A.locator('#task-sheet').screenshot({ path: require('path').resolve(__dirname, '../../screenshots/team-sheet-assign.png') });
  await A.tap('#btn-save-task'); await wait(250);
  ok(await until(async () => (await task(B, 'Logo')).assigneeUid === ua), 'saved from the sheet → developer sees the new person');

  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
