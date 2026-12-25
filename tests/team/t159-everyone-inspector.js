// Nothing for the person picked but others have tasks: Show everyone's. The inspector is only on the owner's screen.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const a = await uidOf(A), d = await uidOf(B);
  await local(A, `const T = (id, x) => st.tasks.push(Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: 1 }, x)); T('Top', { assigneeUid: a.a }); T('one', { parentId: 'Top', assigneeUid: a.a }); T('two', { parentId: 'Top', assigneeUid: a.a }); T('Empty', { assigneeUid: a.a });`, { a, d });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 4));
  ok(await until(() => A.isVisible('#btn-inspect')), 'owner: inspector'); ok(!(await B.isVisible('#btn-inspect')), 'member: none');
  const go = (p, who, inside) => p.evaluate(([w, i]) => { document.getElementById('mode-plan').click(); const s = window.TreeFlowApp.getState(); s.personFilter = w; s.focusedTaskId = i; window.TreeFlowApp.applyRemote(() => {}); window.TreeFlowApp.render(); }, [who, inside]);
  const text = (p) => p.innerText('.empty-state'), btn = (p) => p.locator('#btn-show-everyone').count(), rows = (p) => p.locator('#task-output .task-row').count(), who = (p) => p.evaluate(() => window.TreeFlowApp.getState().personFilter);
  await go(B, d, null); await wait(300);
  ok(/No tasks for you here/.test(await text(B)) && /4 open tasks for other people/.test(await text(B)), 'main list: ' + (await text(B)).replace(/\s+/g, ' ')); await shot(B, 'show-everyone');
  await B.tap('#btn-show-everyone'); await wait(250); ok(await rows(B) === 4 && !(await who(B)), 'one tap: everyone, all tasks');
  await go(B, d, 'Top'); await wait(300); ok(/2 open tasks for other people/.test(await text(B)), 'inside a task: only what is in it'); await B.tap('#btn-show-everyone'); await wait(250); ok(await rows(B) === 2 && !(await who(B)), 'one tap there too');
  await go(B, d, 'Empty'); await wait(300); ok(!(await btn(B)), 'nothing in it for anyone: no button');
  await go(A, d, null); await wait(300); ok(/No tasks for Dev here/.test(await text(A)), 'someone else picked: their name'); await go(A, '__none', null); await wait(300); ok(/No unassigned tasks here/.test(await text(A)), 'Nobody\'s picked'); await A.tap('#btn-show-everyone'); await wait(250); ok(await rows(A) === 4, 'shows them');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
