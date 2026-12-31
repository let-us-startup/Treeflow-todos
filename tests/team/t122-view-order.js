// Views bar: the order is the team's (only the owner can drag), and saved views are deleted from the
// Filters dialog (no × on chips). Members can't delete team views.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, lettingFilter, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  await local(A, `st.views.push({ id: 'v-today', name: 'Today', builtin: false, scope: 'team', groupByPrimary: 'timeline', groupBySecondary: 'none', sortBy: 'dueAsc', showCompleted: false, includeSubtasks: true, flatView: true, selectedTagIds: [] });`);
  ok(await until(async () => B.evaluate(() => window.TreeFlowApp.getState().views.some(v => v.id === 'v-today'))), 'team view reaches the member');
  const chips = (pg) => pg.$$eval('#views-bar .view-chip', els => els.map(e => e.dataset.viewId).join(','));
  for (const pg of [A, B]) { await pg.click('#mode-execute'); await wait(200); }
  ok((await chips(A)).endsWith('v-today'), 'Today starts last: ' + await chips(A));
  ok(await A.$$eval('#views-bar .view-del', e => e.length) === 0, 'no × on chips');
  // Owner holds Today and drags it to the front
  const from = await A.locator('#views-bar .view-chip[data-view-id="v-today"]').boundingBox();
  const to = await A.locator('#views-bar .view-chip').first().boundingBox();
  await A.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await A.mouse.down(); await wait(500);
  for (let i = 1; i <= 12; i++) { await A.mouse.move(from.x + from.width / 2 - (from.x - to.x + 10) * i / 12, from.y + from.height / 2); await wait(30); }
  await A.mouse.up(); await wait(400);
  ok((await chips(A)).startsWith('v-today'), 'owner moved Today first: ' + await chips(A));
  ok(/for the whole team/.test(await A.textContent('#toast')), 'toast says for the whole team');
  ok(await until(async () => (await chips(B)).startsWith('v-today')), "member's order follows: " + await chips(B));
  // The member can't drag
  ok(!(await B.$$eval('#views-bar .view-chip', els => els.some(e => /drag/.test(e.title)))), 'member chips are not draggable');
  // Member: no Delete on the team view
  await B.click('#views-bar .view-chip[data-view-id="v-today"]'); await wait(200);
  await B.click('#btn-toggle-drawer'); await wait(200);
  ok(await B.isHidden('#btn-drawer-delete-view'), 'member: no Delete view on a team view');
  await B.click('#btn-close-drawer'); await wait(150);
  // Owner deletes it from the Filters dialog (two taps)
  await A.click('#views-bar .view-chip[data-view-id="v-today"]'); await wait(200);
  await A.click('#btn-toggle-drawer'); await wait(200);
  ok(await A.isVisible('#btn-drawer-delete-view'), 'owner: Delete view shown');
  await A.click('#btn-drawer-delete-view'); await wait(100);
  await shot(A, 'delete-view-armed');
  ok(/Tap again/.test(await A.textContent('#btn-drawer-delete-view')), 'first tap asks to confirm');
  await A.click('#btn-drawer-delete-view'); await wait(300);
  ok(!(await A.evaluate(() => window.TreeFlowApp.getState().views.some(v => v.id === 'v-today'))), 'owner: deleted');
  ok(/^Delete view/.test(await A.textContent('#btn-drawer-delete-view')), 'back on a built-in view: Delete asks again from the start');
  ok(await until(async () => !(await B.evaluate(() => window.TreeFlowApp.getState().views.some(v => v.id === 'v-today')))), 'deleted for the member too');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
