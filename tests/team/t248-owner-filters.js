// The filter button and + (save a view) are the owner's, with 🔒. A member has neither, and isn't stuck with filters or a view from before.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, lettingFilter, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), F = '#btn-toggle-drawer', P = '#btn-save-view', st = (p, src) => p.evaluate(src);
  await local(A, `[['a', 'Bank', '2020-01-01'], ['b', 'Milk', '']].forEach(([id, title, dueDate], i) => st.tasks.push({ id, title, dueDate, parentId: null, completed: false, tagIds: [], createdAt: Date.now() + i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  for (const p of [A, B]) { await p.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await p.tap('#mode-execute'); await wait(250); }
  const locks = (p) => p.$$eval(`${F} .only-me, ${P} .only-me`, l => l.length);
  ok(await A.isVisible(F) && await A.isVisible(P) && await locks(A) === 2, 'owner: both, each with 🔒'); await shot(A, 't248-owner');
  ok(!await B.isVisible(F) && !await B.isVisible(P), 'member: neither'); ok(await B.isVisible('#btn-search-toggle') && await B.isVisible('#btn-more'), 'search and ⋯ stay'); await shot(B, 't248-member');
  for (const p of [A, B]) await p.setViewportSize({ width: 1280, height: 800 }); await wait(400);
  ok(await A.isVisible(F) && await A.isVisible(P) && !await B.isVisible(F) && !await B.isVisible(P), 'the same on a computer'); await shot(A, 't248-owner-desk'); await shot(B, 't248-member-desk');
  for (const p of [A, B]) await p.setViewportSize({ width: 390, height: 664 }); await wait(200);
  await A.tap(F); await wait(200); ok(await A.isVisible('#filter-drawer'), 'the 🔒 leaves the button working'); await A.tap('#btn-x-drawer'); await wait(150);
  await A.tap(P); await wait(200); ok(await A.isVisible('#saveview-name'), 'and +'); await A.tap('#btn-close-saveview');
  // The owner lets members have them
  await lettingFilter(A, B); ok(await until(async () => await B.isVisible(F) && await B.isVisible(P)) && await until(async () => await locks(A) === 0), 'allowed: a member has both, and no 🔒 for the owner');
  // The member makes a view, saves a filter into Plan, and has one switched on that isn't saved
  await B.tap(P); await B.fill('#saveview-name', 'Hers'); await B.tap('#btn-saveview-confirm'); await wait(400);
  await B.tap('#mode-plan'); await wait(200); await B.tap(F); await wait(200); await B.tap('#drawer-due-pills button >> nth=0'); await wait(150); await B.tap('#btn-drawer-update-view'); await wait(150);
  await B.locator('#drawer-status-pills button').last().tap(); await wait(150);
  const rows = () => B.$$eval('#task-output .task-row', l => l.map(r => r.dataset.taskId).sort().join()); ok(await rows() !== 'a,b', 'filters hide tasks: ' + await rows());
  await st(A, () => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devFilters': false }));
  ok(await until(async () => !await B.isVisible(F) && !await B.isVisible('#filter-drawer')), 'taken back: the button and an open Filters box go away');
  ok(await until(async () => await rows() === 'a,b'), 'and nothing stays hidden: ' + await rows());
  await B.reload(); ok(await until(async () => { try { return await rows() === 'a,b' && !await B.isVisible(F); } catch (_) { return false; } }), 'also after opening the app again');
  // What a member can still do by hand isn't undone by the next update
  await st(B, () => { window.TreeFlowApp.getState().showCompleted = true; window.TreeFlowApp.render(); }); await local(A, `st.tasks.find(t => t.id === 'a').title = 'Bank 2';`); await until(async () => /Bank 2/.test(await B.innerText('#task-output')));
  ok(await st(B, () => window.TreeFlowApp.getState().showCompleted), 'showing completed tasks stays on');
  // Their own view stays, and can be deleted from its 🔒
  await B.tap('#mode-execute'); await wait(250); const chip = '#views-bar .view-chip:has-text("Hers")', box = '#only-me-backdrop'; ok(await B.isVisible(chip), 'their own view stays');
  await B.locator(chip + ' [data-only-me]').tap(); await wait(200); await shot(B, 't248-delete'); await B.tap(box + ' .only-me-delete'); await wait(100); ok(/Its tasks stay/.test(await B.innerText(box)), 'asks first');
  await B.tap(box + ' .only-me-yes'); await wait(300); ok(!await B.$(chip), 'gone'); await wait(1500);
  ok(await st(B, async () => { const T = window.__tfTeam, f = T.fb; return (await f.getDocs(f.collection(T.db, 'users', T.user.uid, 'views'))).empty; }), 'also in the team data');
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
