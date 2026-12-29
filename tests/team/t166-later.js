// Later in a team: reaches the other person, leaves their work and totals; on a shared task it is each person's own.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
const task = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(x => x.id === id), id);
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const T = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: new Date().toLocaleDateString('en-CA'), assigneeUid: a.ub }, x);
    st.tasks.push(T('one', { estimateMin: 60 }), T('two', { estimateMin: 30 }), T('sh', { assigneeUid: null, assigneeUids: [a.ua, a.ub], estimateMin: 120 }));`, { ua, ub });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 3);
  const status = async (p, id, name) => { await p.tap('#mode-plan'); await wait(250); await p.locator(`#task-output .task-row[data-task-id="${id}"] .task-checkbox`).first().tap(); await wait(200); await p.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await wait(400); };
  const parked = (p, id) => p.evaluate((id) => !!document.querySelector(`#task-output .task-row.parked[data-task-id="${id}"]`), id);
  await status(B, 'one', 'Later'); ok(await until(async () => (await task(A, 'one')).status === 'later' && !!(await task(A, 'one')).laterAt), 'a member puts a task aside: reaches the owner'); await A.tap('#mode-plan'); await wait(250); ok(await parked(A, 'one'), 'dimmed for the owner too');
  await status(B, 'sh', 'Later'); ok(await until(async () => { const t = await task(A, 'sh'); return t.statusBy && t.statusBy[ub] === 'later'; }), 'shared: only their own status'); await wait(200);
  ok(await parked(B, 'sh') && !(await parked(A, 'sh')), 'aside for them, still open for the owner');
  await B.tap('#mode-execute'); await wait(300); await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.groupByPrimary = 'none'; s.flatView = true; s.dueFilter = []; s.selectedTagIds = []; window.TreeFlowApp.render(); }); await wait(200);
  ok(/^Later\s*2$/.test((await B.innerText('.later-group .group-header')).trim()), 'Execute: Later 2: ' + JSON.stringify(await B.innerText('.later-group .group-header')));
  await A.tap('#mode-team'); await wait(400); await A.click('#team-page [data-range="today"]'); await wait(250); const c = await A.innerText(`#team-page .wl-card[data-person="${ub}"]`); console.log(JSON.stringify(c)); ok(/1 to go · 30m/.test(c), 'their work: only the 30m left');
  await status(B, 'one', 'Open'); ok(await until(async () => { const t = await task(A, 'one'); return !t.status && !t.laterAt; }), 'back for everyone');
  // put aside today and then given today's date by the owner: back for the member at once
  await local(A, `st.tasks.push(Object.assign({ id: 'new', title: 'new', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: '', assigneeUid: a.ub }));`, { ub });
  await until(async () => !!(await task(B, 'new'))); await status(B, 'new', 'Later'); ok(await until(async () => (await task(A, 'new')).status === 'later') && await parked(B, 'new'), 'a new task, put aside by the member');
  await A.tap('#mode-plan'); await wait(300); await A.locator('#task-output .task-row[data-task-id="new"] [data-quick="due"]').first().tap(); await wait(250); await A.tap(`#dates-backdrop .dp-day[data-iso="${await A.evaluate(() => new Date().toLocaleDateString('en-CA'))}"]`);
  ok(await until(async () => { const t = await task(B, 'new'); return t.dueDate && !t.status && !t.laterAt; }), 'the owner dates it today: Open again for the member'); await wait(300); ok(!(await parked(B, 'new')), 'and in their list');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
