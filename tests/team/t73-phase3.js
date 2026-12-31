// Phase 3: week plan, week filter, completion stamps, reports, comments, folders on two devices, backup.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, uidOf, shot, twoPeople, person, gateText, done, URL, OWNER } = require('./helpers');
const task = (p, title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
const row = (title) => `#task-output .task-row:has(> .task-row-main .task-title-btn:text-is("${title}")), #task-output .task-row:has(.task-title-btn:text-is("${title}"))`;
const rowSel = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}"))`;
const visible = (p) => p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()));
const menu = async (p, item) => { await p.click('#btn-more'); await wait(150); await p.click(`#team-menu-items [data-team="${item}"]`); await wait(250); };

// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now();
    st.tasks.push(
      { id: 'P', title: 'Payments', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '', assigneeUid: a.ub },
      { id: 'S1', title: 'Stripe keys', parentId: 'P', completed: false, tagIds: [], createdAt: n + 1, dueDate: '', estimateMin: 60 },
      { id: 'S2', title: 'Refunds', parentId: 'P', completed: false, tagIds: [], createdAt: n + 2, dueDate: '', estimateMin: 30 },
      { id: 'Q', title: 'Logo', parentId: null, completed: false, tagIds: [], createdAt: n + 3, dueDate: '', estimateMin: 120, assigneeUid: a.ua });`, { ua, ub });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 4);

  // 1. Week plan: owner plans for the developer
  await menu(A, 'plan');
  const wp = await A.innerText('#planner-backdrop .wp-body');
  ok(/This week/.test(wp) && /Next week/.test(wp), 'planner has This week / Next week');
  ok(/Dev Eloper[\s\S]*Nothing planned yet/.test(wp), 'developer starts with nothing planned');
  await A.click('#planner-backdrop [data-addtoggle="' + ub + '"]'); await wait(150);
  ok(/Stripe keys/.test(await A.innerText('#planner-backdrop .wl-card[data-person="' + ub + '"]')), 'candidates are the developer\'s open tasks');
  await A.click('#planner-backdrop .wl-card[data-person="' + ub + '"] .wp-add[aria-label="Plan Stripe keys"]'); await wait(200);
  ok(/0 of 1 done/.test(await A.innerText('#planner-backdrop .wl-card[data-person="' + ub + '"]')), 'planned task listed');
  ok(/1h/.test(await A.innerText('#planner-backdrop .wl-card[data-person="' + ub + '"] .wl-week')), 'planned hours shown (1h)');
  await shot(A, 'team-weekplan');
  await A.click('#planner-backdrop .icon-btn[aria-label="Close"]');
  const monday = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; });
  ok(await until(async () => (await task(B, 'Stripe keys')).plannedWeek === monday), 'developer receives the plan (week of ' + monday + ')');
  await wait(300);
  ok(/This week/.test(await B.innerText(rowSel('Stripe keys') + ' .week-badge')), 'row shows 📅 This week');

  // Developer plans their own task, cannot plan the owner's
  await menu(B, 'plan');
  ok(!(await B.$('#planner-backdrop .wl-card[data-person="' + ua + '"] [data-addtoggle]')), 'developer can\'t plan the owner\'s week');
  await B.click('#planner-backdrop [data-addtoggle="' + ub + '"]'); await wait(150);
  await B.click('#planner-backdrop .wp-add[aria-label="Plan Refunds"]'); await wait(200);
  ok(/0 of 2 done/.test(await B.innerText('#planner-backdrop .wl-card[data-person="' + ub + '"]')), 'developer planned their own task');
  await B.click('#planner-backdrop [data-showweek="' + ub + '"]'); await wait(300);
  const vis = await visible(B);
  ok(vis.includes('Stripe keys') && vis.includes('Refunds') && !vis.includes('Logo'), 'Show → only this week\'s tasks: ' + vis.join(', '));
  ok(await B.isVisible('#week-filter-chip'), 'week filter chip shows');
  await shot(B, 'team-thisweek');
  await B.tap('#week-filter-chip'); await wait(200);
  ok(!(await B.isVisible('#week-filter-chip')), 'tapping the chip turns the week filter off');
  await B.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); });

  // 2. Finishing a task records who and when
  await local(B, "st.tasks.find(t => t.id === 'S1').spentMs = 90 * 60000;");
  await B.click(rowSel('Stripe keys') + ' .task-checkbox'); await wait(300);
  await pickToggle(B);
  ok(await until(async () => { const t = await task(A, 'Stripe keys'); return t.completed && t.completedBy === ub && t.completedAt > Date.now() - 120000; }), 'completion stamped with who and when');
  // Plan hides completed tasks now: show them with the top switch, then un-tick
  await B.click('#btn-list-more'); await B.click('#btn-done-toggle'); await wait(300);
  await B.click(rowSel('Stripe keys') + ' .task-checkbox').catch(() => {}); await wait(300);
  await pickToggle(B);
  const un = await task(B, 'Stripe keys');
  ok(!un.completed && !un.completedAt && !un.completedBy, 'un-ticking clears the stamp');
  await B.click(rowSel('Stripe keys') + ' .task-checkbox').catch(async () => { await local(B, "const t = st.tasks.find(t => t.id === 'S1'); t.completed = true;"); }); await wait(300);
  await pickToggle(B);
  await until(async () => (await task(A, 'Stripe keys')).completed);

  // 3. Reports
  await menu(A, 'reports');
  const rp = await A.innerText('#reports-backdrop .rp-body');
  ok(/1\s*tasks done/.test(rp), 'team total: 1 task done');
  ok(/Dev Eloper[\s\S]*?1 done · 1 of 2 planned done/.test(rp), 'developer: 1 done, 1 of 2 planned');
  ok(/1h estimated[\s\S]*?1h 30m tracked[\s\S]*?\+50%/.test(rp), 'estimate vs timer: +50%');
  await shot(A, 'team-reports');
  await A.click('#reports-backdrop [data-range="last"]'); await wait(150);
  ok(/0\s*tasks done/.test(await A.innerText('#reports-backdrop .rp-body')), 'last week: nothing done');
  await A.click('#reports-backdrop .icon-btn[aria-label="Close"]');

  // 4. Comments
  await A.tap(rowSel('Refunds') + ' .row-edit-action'); await wait(300);
  ok(await until(() => A.isVisible('#sheet-team')), 'edit sheet shows the comments section');
  ok(/Created by You/.test(await A.innerText('#sheet-team .st-meta')), 'sheet says who created the task');
  await A.fill('#sheet-team textarea', 'Use the v2 refunds API');
  await A.press('#sheet-team textarea', 'Enter');
  ok(await until(async () => /Use the v2 refunds API/.test(await A.innerText('#sheet-team .st-list'))), 'comment appears');
  ok(await A.evaluate(() => document.getElementById('task-sheet').classList.contains('open')), 'Enter in a comment does not close the sheet');
  await A.locator('#task-sheet').screenshot({ path: require('path').resolve(__dirname, '../../screenshots/team-comments.png') });
  await A.evaluate(() => document.getElementById('btn-close-sheet') ? document.getElementById('btn-close-sheet').click() : null);
  await A.keyboard.press('Escape'); await wait(200);
  ok(await until(async () => /💬 1/.test(await B.innerText(rowSel('Refunds')).catch(() => ''))), 'developer sees 💬 1 on the row');
  await B.tap(rowSel('Refunds') + ' .row-edit-action'); await wait(300);
  ok(await until(async () => /Olivia Owner[\s\S]*Use the v2 refunds API/.test(await B.innerText('#sheet-team .st-list'))), 'developer reads the owner\'s comment');
  ok(!(await B.$('#sheet-team .st-del')), 'developer cannot delete the owner\'s comment');
  await B.fill('#sheet-team textarea', 'On it');
  await B.click('#sheet-team .st-new .btn');
  ok(await until(async () => (await task(A, 'Refunds')).commentCount === 2), 'comment count is 2');
  const cid = await B.evaluate(() => window.__tfTeam.comments.find(c => c.text === 'Use the v2 refunds API').id);
  ok(/permission-denied/.test(await direct(B, `await f.deleteDoc(f.doc(T.teamRef, 'tasks', 'S2', 'comments', '${cid}'));`)), 'rules: developer cannot delete others\' comments');
  ok(/permission-denied/.test(await direct(B, `await f.addDoc(f.collection(T.teamRef, 'tasks', 'S2', 'comments'), { text: 'x', by: '${ua}', byName: 'x', at: Date.now() });`)), 'rules: cannot comment as someone else');
  await B.keyboard.press('Escape'); await wait(200);
  // the owner deletes the developer's comment
  await A.tap(rowSel('Refunds') + ' .row-edit-action'); await wait(300);
  await until(async () => /On it/.test(await A.innerText('#sheet-team .st-list')));
  A.once('dialog', d => d.accept());
  await A.click('#sheet-team .st-comment:has-text("On it") .st-del');
  ok(await until(async () => (await task(B, 'Refunds')).commentCount === 1), 'owner can delete any comment (count back to 1)');
  await A.keyboard.press('Escape'); await wait(200);

  // 5. Collapsed folders follow the person to another device
  await A.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open')));
  await A.click(rowSel('Payments') + ' .expand-btn'); await wait(200);
  ok(await A.evaluate(() => window.TreeFlowApp.getState().collapsedTaskIds.P === true), 'owner collapses Payments');
  await wait(1500);
  const A2 = await person(browser, 'owner-2nd-device');
  await A2.goto(URL);
  await until(async () => /Sign in/.test(await gateText(A2)));
  await A2.evaluate((e) => window.__tfTestSignIn(e, 'Olivia Owner'), OWNER);
  ok(await until(() => A2.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.TreeFlowApp.getState().collapsedTaskIds.P === true)), 'second device opens with Payments collapsed');
  await A2.click(rowSel('Payments') + ' .expand-btn'); await wait(200);
  ok(await until(() => A.evaluate(() => !window.TreeFlowApp.getState().collapsedTaskIds.P), 6000), 'expanding on the second device expands on the first');
  ok(await B.evaluate(() => !window.TreeFlowApp.getState().collapsedTaskIds.P), 'developer\'s folders are their own');

  // 6. Backup
  const [dl] = await Promise.all([A.waitForEvent('download'), menu(A, 'backup')]);
  const json = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  ok(json.format === 'treeflow-team-backup' && json.tasks.length === 4, 'backup has the 4 tasks');
  ok(json.comments.S2 && json.comments.S2.length === 1 && json.team && json.team.members, 'backup has comments and members');
  await B.click('#btn-more'); await wait(150);
  ok(!(await B.$('#team-menu-items [data-team="backup"]')), 'no backup item for the developer');

  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
