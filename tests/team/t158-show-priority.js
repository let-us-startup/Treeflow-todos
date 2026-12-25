// Show Priority box: a member's switch stays on their screen; the owner's save turns it on for everyone in that view.
const { chromium } = require('playwright');
const { ok, wait, until, local, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `st.tasks.push({ id: 'a', title: 'Job', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: Date.now(), prioRank: 1 });`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 1));
  const view = async (p, name) => { await p.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; document.getElementById('mode-execute').click(); }); await wait(200); await p.locator('#views-bar .view-chip', { hasText: name }).first().click(); await wait(250); };
  const lane = (p) => p.locator('#prio-lane').count(), tick = (p) => p.evaluate(() => document.getElementById('chk-show-priority').click());
  await view(A, 'Deadlines'); await view(B, 'Deadlines');
  ok(!(await lane(A)) && !(await lane(B)), 'hidden for both to begin with');
  await tick(B); await wait(300); ok(await lane(B) === 1 && !(await lane(A)), 'a member: only on their screen'); await view(B, 'Timeline'); await view(B, 'Deadlines'); ok(!(await lane(B)), 'and gone when they reopen the view');
  await tick(A); await A.evaluate(() => document.getElementById('btn-drawer-update-view').click());
  ok(await until(async () => await lane(B) === 1), 'saved by the owner: everyone gets it');
  await view(B, 'Timeline'); ok(!(await lane(B)), 'only in that view');
  await A.reload(); await wait(1500); await view(A, 'Deadlines'); ok(await until(async () => await lane(A) === 1), 'and it stays after a refresh');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
