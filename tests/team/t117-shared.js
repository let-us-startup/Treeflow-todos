// Shared tasks: several people on one task, each ticks it off for themselves.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const row = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}"))`;
const task = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(x => x.id === id), id);
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; const today = await pg.$('#pick-done-today'); await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' || cur === 'Done for today' ? 'Open' : today ? 'Done for today' : 'Closed'}"))`); await pg.waitForTimeout(250); };
// A task with open subtasks asks first: tick them all by hand, then "Mark as done"
const tickSubs = async (p) => { await p.waitForTimeout(200); if (!(await p.isVisible('#subs-backdrop.open'))) return false; for (let i = 0; i < 20 && await p.isDisabled('#subs-backdrop .subs-done'); i++) { await p.locator('#subs-backdrop [data-sub][aria-checked="false"]').last().tap(); await p.waitForTimeout(120); } await p.tap('#subs-backdrop .subs-done'); await p.waitForTimeout(300); return true; };
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  const today = await A.evaluate(() => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  await local(A, `const n = Date.now();
    st.tasks.push(
      { id: 'T', title: 'Submit timesheet', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: a, estimateMin: 60 },
      { id: 'P', title: 'Training', parentId: null, completed: false, tagIds: [], createdAt: n + 1, dueDate: a },
      { id: 'P1', title: 'Watch video', parentId: 'P', completed: false, tagIds: [], createdAt: n + 2, estimateMin: 30 },
      { id: 'R', title: 'Stand-up notes', parentId: null, completed: false, tagIds: [], createdAt: n + 3, dueDate: a, repeatDays: [0,1,2,3,4,5,6], estimateMin: 15 });`, today);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 4);

  // 1. Owner picks both people in the Assign picker
  await A.tap(`${row('Submit timesheet')} [data-quick="assign"]`); await wait(250);
  await A.tap('#pick-backdrop .pick-item:has-text("Olivia Owner")'); await wait(150);
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150);
  ok(/Done · 2 people/.test(await A.textContent('#pick-backdrop .pick-link')), 'picker: both ticked, Done · 2 people');
  await A.tap('#pick-backdrop .pick-link'); await wait(300);
  let t = await task(A, 'T');
  ok(JSON.stringify(t.assigneeUids) === JSON.stringify([ua, ub]) && !t.assigneeUid, 'saved as two people');
  ok(/0 of 2/.test(await A.textContent(`${row('Submit timesheet')} .assign-chip`)), 'chip shows 0 of 2');
  await shot(A, 'shared-chip');
  await local(A, `['P','R'].forEach(id => { const t = st.tasks.find(x => x.id === id); t.assigneeUids = [a.ua, a.ub]; t.assigneeUid = null; });`, { ua, ub });
  await until(async () => ((await task(B, 'R')) || {}).assigneeUids && ((await task(B, 'T')) || {}).assigneeUids);
  await wait(500);

  // 2. Dev ticks it: done for Dev only
  await B.tap(`${row('Submit timesheet')} .task-checkbox`); await wait(300);
  await pickToggle(B);
  t = await task(B, 'T');
  ok(t.doneBy && t.doneBy[ub] && !t.completed, 'dev: done for dev, task still open overall');
  ok(!(await B.isVisible(row('Submit timesheet'))), "dev: it leaves the dev's list");
  ok(await until(async () => /1 of 2/.test(await A.textContent(`${row('Submit timesheet')} .assign-chip`).catch(() => ''))), 'owner: still open, chip 1 of 2');
  ok(!(await A.$eval(`${row('Submit timesheet')} .task-checkbox`, e => e.classList.contains('checked'))), "owner's box not ticked");

  // 3. Team tab: 1h each
  await A.click('#mode-team'); await wait(250);
  await A.click('#team-page [data-range="today"]'); await wait(200);
  const card = (uid) => A.innerText(`#team-page .wl-card[data-person="${uid}"]`);
  const ca = await card(ua), cb = await card(ub);
  console.log('owner card:', JSON.stringify(ca), '| dev card:', JSON.stringify(cb));
  ok(/3 to go · 1h 45m/.test(ca) && /Ready to start/.test(ca), 'owner: timesheet 1h + video 30m + stand-up 15m, none done');
  ok(/1\s+task done\s+1h\s+of work done/.test(cb) && /2 to go · 45m/.test(cb), 'dev: timesheet done, 1h each');
  await A.click('#mode-plan'); await wait(250);

  // 4. Owner ticks it too: now done for everyone
  await A.tap(`${row('Submit timesheet')} .task-checkbox`); await wait(300);
  await pickToggle(A);
  t = await task(A, 'T');
  ok(t.completed && t.doneBy[ua] && t.doneBy[ub], 'both ticked → completed');

  // 5. Subtasks follow the parent's people; ticking the parent ticks your part of them
  await B.tap(`${row('Training')} .task-checkbox`); await wait(300);
  await pickToggle(B); await tickSubs(B);
  const p1 = await task(B, 'P1');
  ok(p1.doneBy && p1.doneBy[ub] && !p1.completed, "dev ticks Training: dev's part of Watch video done, owner's not");

  // 6. Repeating: each person does each round; it moves on when both have
  await B.tap(`${row('Stand-up notes')} .task-checkbox`); await wait(300);
  await pickToggle(B);
  let r = await task(B, 'R');
  ok(r.dueDate === today && r.doneLog.length === 1 && r.doneLog[0].by === ub, 'dev did today: logged for dev, still due today');
  await until(async () => ((await task(A, 'R')).doneLog || []).length === 1);
  ok(await A.isVisible(row('Stand-up notes')), 'owner still sees it today');
  await A.tap(`${row('Stand-up notes')} .task-checkbox`); await wait(300);
  await pickToggle(A);
  r = await task(A, 'R');
  ok(r.dueDate > today && r.doneLog.length === 2 && !r.doneBy, 'owner did it too: next round');

  // 7. Who's where? Owner looking at the dev's list ticks for the dev
  await local(A, `st.tasks.push({ id: 'W', title: 'Fill survey', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: '', assigneeUids: [a.ua, a.ub], assigneeUid: null });`, { ua, ub });
  await A.evaluate((u) => { window.TreeFlowApp.getState().personFilter = u; window.TreeFlowApp.render(); }, ub); await wait(300);
  await A.tap(`${row('Fill survey')} .task-checkbox`); await wait(300);
  ok(await A.isVisible('#pick-backdrop.open') && /Who's where/.test(await A.textContent('#pick-backdrop .modal-title')), "someone else's list: Who's where? opens");
  await shot(A, 'shared-who-done');
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150);
  ok(/Dev's status/.test(await A.textContent('#pick-backdrop .modal-title')), "tapping a person opens their status");
  await A.tap('#pick-backdrop .pick-item:has-text("Closed")'); await wait(300);
  let w = await task(A, 'W');
  ok(w.doneBy && w.doneBy[ub] && !w.doneBy[ua] && !w.completed, 'saved: dev done, owner not');
  await A.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await wait(200);

  // 8. Rules: the dev may take themselves off, but not the owner
  await until(async () => !!(await task(B, 'W')));
  await local(B, `const t = st.tasks.find(x => x.id === 'W'); t.assigneeUids = null; t.assigneeUid = a;`, ub);
  await wait(800);
  w = await task(B, 'W');
  ok(JSON.stringify(w.assigneeUids) === JSON.stringify([ua, ub]), 'dev removing the owner is undone');
  await local(B, `const t = st.tasks.find(x => x.id === 'W'); t.assigneeUids = null; t.assigneeUid = a;`, ua);
  ok(await until(async () => { const x = await task(A, 'W'); return x && x.assigneeUid === ua && !x.assigneeUids; }), 'dev taking themselves off reaches the owner');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
