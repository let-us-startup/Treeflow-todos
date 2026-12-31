// The owner deletes Timeline, By Time or Deadlines for the whole team, and brings them back; members can't.
const { chromium } = require('playwright');
const { ok, wait, until, shot, twoPeople, lettingFilter, direct, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  const chips = (p) => p.$$eval('#views-bar .view-chip', l => l.map(c => c.textContent.replace('🔒', '') + (c.classList.contains('active') ? '*' : '')).join());
  const del = async (p) => { if (!(await p.isVisible('#btn-drawer-delete-view'))) await p.click('#btn-toggle-drawer'); await p.click('#btn-drawer-delete-view'); await p.click('#btn-drawer-delete-view'); await wait(200); };
  const has = (p, want) => until(async () => (await chips(p)) === want);
  await A.click('#mode-execute'); await B.click('#mode-execute'); await wait(300);
  ok(await chips(B) === 'Timeline*,By Time,Deadlines', 'member starts on Timeline: ' + await chips(B));
  await B.click('#btn-toggle-drawer'); ok(await B.isHidden('#btn-drawer-delete-view'), 'member: no Delete'); await B.click('#btn-close-drawer');
  await del(A); ok(/deleted for the whole team/.test(await A.textContent('#toast')), 'owner is told it is for the whole team'); await shot(A, 't263-team');
  ok(await has(B, 'By Time*,Deadlines'), 'member had it open: the next view instead: ' + await chips(B));
  ok(await B.evaluate(() => { const s = window.TreeFlowApp.getState(); return s.groupByPrimary === s.views.find(v => v.id === s.activeViewId).groupByPrimary; }), 'with the settings of that view');
  ok(await B.evaluate(() => window.TreeFlowApp.openPlace('view-timeline', '')) === false, 'a link to it says that it is not there');
  await B.click('#btn-save-view'); ok(await B.isHidden('#gone-views'), 'member: nothing to bring back'); await B.click('#btn-close-saveview');
  ok(/permission/.test(await direct(B, "await f.deleteDoc(f.doc(f.collection(T.teamRef, 'views'), 'view-timeline'));")), 'the rules stop a member too');
  await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready)); ok(await has(B, 'By Time*,Deadlines'), 'after a reload too: ' + await chips(B));
  ok(await A.evaluate(() => { const c = window.TreeFlowApp.startChoices(); return c.views.some(v => v.id === c.fallbackView); }), 'Team settings: the starting view is one that exists');
  await del(A); await has(B, 'Deadlines*'); ok(await chips(B) === 'Deadlines*', 'By Time too');
  await A.click('#btn-drawer-delete-view'); ok(/last view your team has/.test(await A.textContent('#toast')), 'the last one stays'); await A.click('#btn-close-drawer');
  await A.click('#btn-save-view'); await A.click('#gone-views button:text-is("Timeline")');
  ok(await has(B, 'Timeline,Deadlines*'), 'back for the member, who stays where they are: ' + await chips(B)); ok(await chips(A) === 'Timeline*,Deadlines', 'and for the owner');
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready)); await wait(1500);
  ok(await chips(A) === 'Timeline*,Deadlines' && await chips(B) === 'Timeline,Deadlines*', 'stays so after a reload');
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
