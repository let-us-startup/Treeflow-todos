// Team views: the owner hides groups and saves a "Today" team view; "Update for team" reaches everyone.
// Members see the 👥 badge, can hide groups on their own screen, but can't update the team view.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const n = Date.now();
    st.tasks.push(
      { id: 'a', title: 'Due today', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: iso(0) },
      { id: 'c', title: 'Tomorrow job', parentId: null, completed: false, tagIds: [], createdAt: n + 1, dueDate: iso(1) },
      { id: 'e', title: 'Someday', parentId: null, completed: false, tagIds: [], createdAt: n + 2 });`);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 3);
  const groups = (pg) => pg.$$eval('#task-output .group-header .group-header-left', els => els.filter(e => !e.closest('.group-body')).map(e => e.textContent.trim()).join(','));
  const hide = async (pg, label) => {
    await pg.evaluate((label) => { const h = [...document.querySelectorAll('#task-output .group-header')].find(x => !x.closest('.group-body') && x.querySelector('.group-header-left').textContent.trim() === label); h.querySelector('.group-menu-btn').click(); }, label); await wait(150);
    await pg.click('#pick-backdrop .pick-item:has-text("Hide this group")'); await wait(250);
  };
  // Owner: Timeline, hide Tomorrow, save as a team view
  await A.click('#mode-execute'); await wait(150);
  await A.click('#views-bar .view-chip:has-text("Timeline")'); await wait(250);
  await hide(A, 'Tomorrow');
  await A.click('#btn-toggle-drawer'); await wait(200);
  await A.click('#btn-drawer-save-view'); await wait(200);
  await A.fill('#saveview-name', 'Today'); await A.click('#btn-saveview-confirm'); await wait(400);
  ok(await until(async () => B.evaluate(() => !!window.TreeFlowApp.getState().views.find(v => v.name === 'Today'))), 'team view reaches the member');
  // Member: 👥 badge, and the view hides Tomorrow
  await B.click('#mode-execute'); await wait(150);
  ok((await B.textContent('#views-bar .view-chip:has-text("Today")')).includes('👥'), 'member sees the 👥 team badge');
  await B.click('#views-bar .view-chip:has-text("Today")'); await wait(300);
  ok(!/Tomorrow/.test(await groups(B)), "member's Today view hides Tomorrow: " + await groups(B));
  // Owner hides No dates and updates the team view
  await A.click('#btn-close-drawer').catch(() => {}); await wait(150);
  await hide(A, 'No dates');
  await A.click('#btn-toggle-drawer'); await wait(200);
  ok(/Update for team/.test(await A.textContent('#btn-drawer-update-view')) && await A.isVisible('#btn-drawer-update-view'), 'owner: Update for team');
  ok(/Team view/.test(await A.textContent('#drawer-scope-note')), 'owner: note says Team view');
  await shot(A, 'update-for-team');
  await A.click('#btn-drawer-update-view'); await wait(400);
  await A.click('#btn-close-drawer'); await wait(150);
  ok(await until(async () => { await B.click('#views-bar .view-chip:has-text("Today")').catch(() => {}); return !/No dates/.test(await groups(B)); }), "update reaches the member: " + await groups(B));
  // Member hides Today on their own screen: no Update button, the team view stays
  await hide(B, 'Today');
  await B.click('#btn-toggle-drawer'); await wait(200);
  ok(await B.isHidden('#btn-drawer-update-view'), 'member: no Update for team');
  ok(/Only the owner can update/.test(await B.textContent('#drawer-scope-note')), 'member: note says only the owner can update');
  await B.click('#btn-close-drawer'); await wait(500);
  const av = await A.evaluate(() => window.TreeFlowApp.getState().views.find(v => v.name === 'Today').hiddenGroups.map(g => g.label).sort().join(','));
  ok(av === 'No dates,Tomorrow', "member's change doesn't touch the team view: " + av);
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
