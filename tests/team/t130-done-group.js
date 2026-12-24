// Done-group statuses in the team stats: In review counts as done on the day it got there, per person on a
// shared task; closing it later doesn't count it again; the owner's groups reach everyone.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
const task = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(x => x.id === id), id);
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  const today = await A.evaluate(() => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  await local(A, `const n = Date.now(), T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: a.today, assigneeUid: a.ub }, x);
    st.tasks.push(T('one', 'Solo', { estimateMin: 60 }), T('two', 'Second', { estimateMin: 30 }),
      T('sh', 'Together', { assigneeUid: null, assigneeUids: [a.ua, a.ub], estimateMin: 120 }));`, { ua, ub, today });
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 3);
  const status = async (p, id, name) => {
    await p.tap('#mode-plan'); await wait(250);
    await p.locator(`#task-output .task-row[data-task-id="${id}"] .task-checkbox`).first().tap(); await wait(200);
    await p.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await wait(400);
  };
  const card = async (p, uid) => { await p.tap('#mode-team'); await wait(300); await p.click('#team-page [data-range="today"]'); await wait(250); return p.innerText(`#team-page .wl-card[data-person="${uid}"]`); };
  let c = await card(B, ub);
  ok(/Ready to start/.test(c) && /3 to go · 3h 30m/.test(c), 'before: 0 of 3, 3h 30m left ' + JSON.stringify(c));
  await status(B, 'one', 'In review');
  c = await card(B, ub);
  ok(/1\s+task done\s+1h\s+of work done/.test(c) && /2 to go · 2h 30m/.test(c), 'In review: 1 of 3 done, 2h 30m left ' + JSON.stringify(c));
  await status(B, 'sh', 'In review');
  c = await card(B, ub);
  ok(/2\s+tasks done/.test(c) && /1 to go · 30m/.test(c), "shared: Dev's part done " + JSON.stringify(c));
  ok(await until(async () => { const x = await task(A, 'sh'); return x && x.statusBy && x.statusBy[ub] === 'review' && x.statusDoneAt && x.statusDoneAt[ub]; }), 'reaches the owner with its day');
  c = await card(A, ua);
  ok(/Ready to start/.test(c) && /1 to go · 2h/.test(c), "the owner's part is still open " + JSON.stringify(c));
  await A.tap('#mode-plan'); await wait(250);
  ok(await A.isVisible('.task-row[data-task-id="sh"]'), 'owner still sees it in the list');
  await B.tap('#mode-plan'); await wait(250);
  ok(!(await B.isVisible('.task-row[data-task-id="sh"]')), 'hidden for Dev');
  await status(A, 'sh', 'In review');
  c = await card(A, ua);
  ok(/All done[^]*1\s+task done/.test(c), 'both in review: owner 1 of 1 ' + JSON.stringify(c));
  c = await card(A, ub);
  ok(/2\s+tasks done[^]*1 to go/.test(c), 'Dev still 2 of 3, not counted twice ' + JSON.stringify(c));
  // Report: closing it afterwards doesn't move or double it
  const report = () => A.evaluate(() => { const b = document.querySelector('#reports-backdrop .rp-totals'); return b ? b.innerText.replace(/\s+/g, ' ') : ''; });
  await local(A, `const t = st.tasks.find(t => t.id === 'one'); t.completed = true; t.completedAt = Date.now(); t.completedBy = a;`, ub);
  await wait(500);
  c = await card(A, ub);
  ok(/2\s+tasks done[^]*1 to go/.test(c), 'Solo closed later: still counted once ' + JSON.stringify(c));
await A.evaluate(() => window.TreeFlowApp.openReports()); await wait(300);
  const rp = await report();
  ok(/3 tasks done/.test(rp), 'Reports: Solo once + Together for each person = 3: ' + rp);
  // The day it entered Done counts, not the day it was closed
  await local(A, `const t = st.tasks.find(t => t.id === 'one'); t.statusDoneAt = { _: Date.now() - 40 * 864e5 };`, null);
  await wait(400);
  await A.evaluate(() => { const b = document.querySelector('#reports-backdrop [data-range="week"]'); if (b) b.click(); }); await wait(200);
  ok(/2 tasks done/.test(await report()), 'counted on the day it entered Done: ' + await report());
  await local(A, `st.statusList = [{ id: 'open', name: 'Open' }, { id: 'review', name: 'In review', done: false }, { id: 'closed', name: 'Closed' }];`, null);
  ok(await until(async () => !(await B.evaluate(() => document.querySelector('.task-row[data-task-id="sh"]') === null))), "owner moves In review to Active: it's back in Dev's list");
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
