// Lock: only the owner can switch it or go around it; a member's new task lands in Random for everyone.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `[['Features', null], ['Chat', 'Features']].forEach(([t, parentId], i) => st.tasks.push({ id: t, title: t, parentId, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  const plan = async (p) => { await p.evaluate(() => { document.getElementById('mode-plan').click(); window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await wait(250); };
  const edit = async (p) => { await p.evaluate(() => document.querySelector('#task-output .task-row[data-task-id="Features"] [title^="Edit"]').click()); await wait(350); };
  const add = async (p) => { await p.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = 'Features'; window.TreeFlowApp.render(); }); await p.tap('#fab-add-task'); await wait(350); };
  const kids = (p) => p.evaluate(() => { const ts = window.TreeFlowApp.getState().tasks, r = ts.find(t => t.title === 'Random'); const n = (id) => ts.filter(t => t.parentId === id).map(t => t.title).sort().join(); return n('Features') + ' | ' + (r ? n(r.id) : ''); });
  await plan(A); await plan(B);
  await edit(A); await A.tap('#sheet-more-chip'); await A.tap('#more-lock'); await A.tap('#btn-save-task');
  ok(await until(() => B.evaluate(() => document.querySelectorAll('#task-output .lock-mark').length === 1)), 'the member sees the lock');
  await edit(B); ok(!(await B.$('#sheet-lock-chip')) && !(await (async () => { await B.tap('#sheet-more-chip'); const x = await B.$('#more-lock'); await B.tap('#pick-backdrop [aria-label="Close"]'); return x; })()) && await B.isVisible('.lock-hint'), 'a member cannot unlock'); await B.fill('#task-desc-input', 'note'); await B.tap('#btn-save-task'); await wait(500);
  ok(await until(() => A.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(x => x.id === 'Features'); return t.description === 'note' && t.isLocked === true; })), "a member's edit keeps the lock");
  await add(B); ok(await B.textContent('#loc-trigger-text') === 'Features\u00a0/ Random' && !(await B.$('#btn-lock-direct')), 'a member gets no way around it'); ok(/locked to keep it tidy\. To skip Random, pick one of its subtasks\./.test(await B.innerText('#lock-note')), 'a member: why, and what to do instead'); await shot(B, 'lock-member');
  await B.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; }); await B.fill('#task-title-input', 'Chat idea'); await wait(350); if (await B.isVisible('.loc-look')) { await B.locator('.loc-look').first().tap(); await wait(250); ok(!(await B.$('.look-lock')) && await B.locator('#look-backdrop .lock-mark').count() === 1, 'the box: a member sees the lock but no button'); await B.tap('#look-backdrop .tbx-close'); await wait(200); } else ok(false, 'no box to look into');
  await B.fill('#task-title-input', 'Idea'); await B.tap('#btn-save-task'); ok(await until(async () => await kids(A) === 'Chat,Random | Idea'), 'lands in Random, also for the owner ' + await kids(A));
  await add(A); ok(await A.isVisible('#btn-lock-direct'), 'the owner can'); await A.tap('#btn-lock-direct'); await A.fill('#task-title-input', 'Payments'); await A.tap('#btn-save-task'); ok(await until(async () => await kids(B) === 'Chat,Payments,Random | Idea'), 'directly ' + await kids(B));
  await local(B, `st.tasks.find(t => t.id === 'Features').isLocked = false;`); await wait(1500); ok(await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'Features').isLocked === true), 'the rules stop a member from unlocking');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
