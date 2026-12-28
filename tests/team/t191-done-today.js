// "Done for today" on repeating tasks: no question about subtasks. Closed ends the repeat, once they are done. 🎯 before goals.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B), ua = await uidOf(A);
  const D = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }; return { t0: iso(0), t1: iso(1) }; });
  const ALL = '[0,1,2,3,4,5,6]';
  const set = async (code) => { await local(A, `const n = Date.now(), D = a.D, b = a.ub, me = a.ua, T = (id, x) => Object.assign({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, assigneeUid: me, dueDate: '' }, x); st.tasks.length = 0; ${code}`, { D, ub, ua }); await wait(300);
    await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; s.showCompleted = true; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); }); await wait(250); };
  const get = (id, p = A) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id), id);
  const status = async (id, p = A) => { await p.locator(`#task-output .task-row[data-task-id="${id}"] .task-checkbox`).first().click(); await wait(300); };
  const pick = async (name, p = A) => { await p.click(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await wait(350); };
  const toast = (p = A) => p.innerText('#toast');
  const box = (p = A) => p.isVisible('#subs-backdrop.open');
  const names = (p = A) => p.$$eval('#pick-backdrop .pick-name', e => e.map(x => x.textContent.trim()));
  const base = `st.tasks.push(T('r', { dueDate: D.t0, estimateMin: 30, repeatDays: ${ALL}, isGoal: true }), T('k1', { parentId: 'r', assigneeUid: null }), T('k2', { parentId: 'r', assigneeUid: null, completed: true, completedAt: n }), T('p', {}));`;
  await set(base);
  await status('p'); ok(!(await names()).includes('Done for today') && !/repeat/.test(await A.innerText('#pick-backdrop')), 'not on a task that does not repeat'); await A.click('#pick-backdrop [aria-label="Close"]');
  await status('r'); ok((await names())[0] === 'Done for today' && /Comes back tomorrow/.test(await A.innerText('#pick-done-today')) && /Ends it, won't repeat again/.test(await A.innerText('#pick-backdrop')), 'first in the box, and what Closed does'); ok(await A.$$eval('#pick-backdrop .pick-item', e => e.every(x => x.querySelectorAll('.pick-sub').length < 2)), 'one line each'); await shot(A, 't191-status');
  await pick('Done for today'); let t = await get('r');
  ok(!(await box()) && !t.completed && t.dueDate === D.t1 && t.doneLog.length === 1 && !(await get('k2')).completed, 'no question, back tomorrow, its subtasks open again');
  ok(/Done for today · 1 of 2 subtasks not done/.test(await toast()), 'says what was left: ' + await toast()); await shot(A, 't191-toast');
  await A.click('#toast button'); await wait(300); t = await get('r'); ok(t.dueDate === D.t0 && !t.doneLog && (await get('k2')).completed, 'Undo');
  await status('r'); await pick('Done for today'); await status('r'); ok(await A.$eval('#pick-done-today', e => e.classList.contains('sel')), 'then it is the one marked');
  await pick('Open'); t = await get('r'); ok(t.dueDate === D.t0 && !(t.doneLog || []).length, 'Open: not done after all');
  // Closed
  await set(base); await status('r'); await pick('Closed'); ok(await box() && !(await get('r')).completed, 'Closed asks about the open subtask');
  await A.click('#subs-backdrop [data-sub="k1"]'); await A.click('#subs-backdrop .subs-done'); await wait(400); t = await get('r');
  ok(t.completed && t.doneLog.length === 1 && t.repeatDays.length === 7 && (await get('k1')).completed && (await get('k2')).completed, 'then it ends, with its subtasks'); ok(/Closed · won't repeat again/.test(await toast()), await toast());
  ok(await until(async () => (await get('r', B) || {}).completed === true), 'ended for the team');
  const rowText = await A.locator('#task-output .task-row[data-task-id="r"]').first().innerText(); ok(!/Every day|Done today/.test(rowText), 'its card no longer says it repeats: ' + JSON.stringify(rowText));
  await A.click('#mode-team'); await A.click('#team-page [data-range="tomorrow"]'); await wait(200); ok(/Nothing due/.test(await A.innerText(`#team-page .wl-card[data-person="${ua}"]`)), 'no work tomorrow');
  await A.click('#team-page [data-range="today"]'); await wait(200); ok(/30m\s+of work done/.test(await A.innerText(`#team-page .wl-card[data-person="${ua}"]`)), 'today it counts once: ' + JSON.stringify(await A.innerText(`#team-page .wl-card[data-person="${ua}"]`))); await A.click('#mode-plan'); await wait(200);
  await status('r'); ok(!(await names()).includes('Done for today'), 'ended: only the usual statuses'); await pick('Open'); t = await get('r'); ok(!t.completed && t.dueDate === D.t0 && t.repeatDays.length === 7 && !(t.doneLog || []).length, 'back to Open: it repeats again');
  // Closed after today's round is done, and its Undo
  await set(`st.tasks.push(T('r', { dueDate: D.t0, repeatDays: ${ALL} }));`); await status('r'); await pick('Done for today'); ok(/back tomorrow/.test(await toast()), await toast());
  await status('r'); await pick('Closed'); t = await get('r'); ok(t.completed && t.doneLog.length === 1, 'done today, then Closed: ends, one round'); await A.click('#toast button'); await wait(300); t = await get('r'); ok(!t.completed && t.dueDate === D.t1, 'Undo: repeats again');
  // From the task's own sheet
  await set(base); await A.click('#task-output .task-row[data-task-id="r"] [title="Edit task"]'); await wait(300); await A.click('#sheet-status-chip'); await wait(200); await pick('Done for today'); ok(/Done for today/.test(await A.innerText('#sheet-status-chip')), 'picked in the sheet'); await A.click('#btn-save-task'); await wait(400); t = await get('r'); ok(t.dueDate === D.t1 && !t.completed && !(await box()), 'saved: done for today');
  // Shared: each person's own day; Closed ends it for everyone
  await set(`st.tasks.push(T('r', { dueDate: D.t0, repeatDays: ${ALL}, assigneeUid: null, assigneeUids: [b, me] }), T('k', { parentId: 'r', assigneeUid: null }));`);
  await until(async () => !!(await get('k', B))); await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showCompleted = true; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); }); await wait(250);
  await status('r', B); await pick('Done for today', B); t = await get('r', B);
  ok(!(await box(B)) && t.doneBy && t.doneBy[ub] && !t.doneBy[ua] && t.dueDate === D.t0, 'their part of today only: ' + await toast(B));
  ok(await until(async () => ((await get('r')) || {}).doneBy), 'reaches the owner'); await status('r'); await pick('Done for today'); t = await get('r'); ok(t.dueDate === D.t1 && !t.doneBy && t.doneLog.length === 2, 'both done: next round tomorrow');
  // Only the owner ends a shared one
  const item = (p) => p.locator('#pick-backdrop .pick-item').filter({ hasText: 'Closed' });
  await until(async () => (await get('r', B)).dueDate === D.t1); await status('r', B); ok(await item(B).isDisabled() && /Closed Only the owner can end it 🔒/.test((await item(B).innerText()).replace(/\s+/g, ' ')), 'teammate: Closed is locked'); await shot(B, 't191-locked');
  await item(B).click({ force: true }).catch(() => {}); await wait(200); ok(!(await get('r', B)).completed, 'nothing happens'); await B.click('#pick-backdrop [aria-label="Close"]');
  await B.click('#task-output .task-row[data-task-id="r"] [title="Edit task"]'); await wait(300); await B.click('#sheet-status-chip'); await wait(200); ok(await item(B).isDisabled(), 'also in the sheet'); await B.click('#pick-backdrop [aria-label="Close"]'); await B.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(300);
  await status('r'); ok(!(await item(A).isDisabled()) && /Ends it for everyone/.test(await item(A).innerText()), 'owner: open to them'); await pick('Closed'); ok(await box(), 'Closed asks'); await A.click('#subs-backdrop [data-sub="k"]'); await A.click('#subs-backdrop .subs-done'); await wait(300);
  ok(await until(async () => (await get('r', B)).completed), 'ended for everyone');
  // Their own repeating task, and a parent over a shared repeating one
  await set(`st.tasks.push(T('o', { assigneeUid: b, dueDate: D.t0, repeatDays: ${ALL} }), T('top', { assigneeUid: b }), T('s', { parentId: 'top', assigneeUid: null, assigneeUids: [b, me], dueDate: D.t1, repeatDays: ${ALL}, doneLog: [{ at: n - 1, by: b }, { at: n, by: me, prevDue: D.t0 }] }));`);
  await until(async () => !!(await get('s', B))); await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showCompleted = true; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); }); await wait(250);
  await status('o', B); ok(/Ends it, won't repeat/.test(await item(B).innerText())); await pick('Closed', B); ok((await get('o', B)).completed, 'a teammate can end a task that is only theirs');
  await status('top', B); await pick('Closed', B); ok((await get('top', B)).completed && !(await get('s', B)).completed, 'closing the parent leaves the shared repeating one going');
  // 🎯
  await set(`st.tasks.push(T('g', { isGoal: true, title: 'Hit 1,000 users with a title long enough for two lines on a small phone screen' }), T('c', { parentId: 'g' }), T('d', { parentId: 'c' }));`);
  const icon = (sel) => A.$eval(sel, e => getComputedStyle(e, '::before').content.includes('🎯')); const tt = (id) => `#task-output .task-row[data-task-id="${id}"] .task-title-btn`;
  ok(await icon(tt('g')) && await A.$eval(tt('g'), e => e.clientHeight < 50), 'on the goal card'); await shot(A, 't191-goal');
  await A.click(tt('g')); await wait(300); ok(await icon('.focused-root-title') && !/🎯 Goal/.test(await A.innerText('.focused-root-chips')) && !(await icon(tt('c'))), 'opened goal: in its title, not on its subtasks'); await shot(A, 't191-goal-open');
  await A.click(tt('c')); await wait(300); ok(await A.$$eval('#breadcrumbs .crumb-btn', e => e.some(x => x.classList.contains('is-goal'))), 'in the path');
  await A.click('#task-output .task-row[data-task-id="d"] [title="Edit task"]'); await wait(300); await A.click('#loc-trigger'); await wait(300); ok(await A.$$eval('#loc-dd-list .is-goal', e => e.length) > 0, 'when picking a location'); await shot(A, 't191-loc');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
