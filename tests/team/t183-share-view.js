// "Save for team" is there on private views too: it shares the view (after a question). From Plan it makes a new team view.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, lettingFilter, done } = require('./helpers');
const views = (p) => p.evaluate(() => window.TreeFlowApp.getState().views.filter(v => !v.builtin).map(v => v.name + ':' + v.scope).join());
const btn = '#btn-drawer-team-view';
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  await local(A, "st.tasks.push({ id: 'a', title: 'One', parentId: null, completed: false, tagIds: [], createdAt: 1 });");
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 1));
  const make = async (p, name) => { await p.click('#mode-execute'); await wait(150); await p.click('#views-bar .view-chip:has-text("Timeline")'); await wait(200); await p.click('#btn-toggle-drawer'); await wait(200); await p.selectOption('#group-by-primary', 'status'); await p.click('#btn-drawer-save-view'); await wait(200);
    await p.fill('#saveview-name', name); if (await p.isVisible('#saveview-scope')) await p.click('#saveview-scope label:has-text("Only me")'); await p.click('#btn-saveview-confirm'); await wait(500); };
  await make(A, 'Status'); await until(() => A.evaluate(() => window.__tfTeam.personalViews.length === 1));
  ok(await views(A) === 'Status:personal' && await views(B) === '', 'private: only the owner has it');
  await A.click('#btn-toggle-drawer'); await wait(200);
  ok(await A.isVisible(btn) && await A.isEnabled(btn) && await A.isDisabled('#btn-drawer-update-view'), 'Save for team is there, even with nothing changed');
  ok(/shows it to everyone/.test(await A.innerText('#drawer-scope-note')), await A.innerText('#drawer-scope-note'));
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fits'); await A.locator(btn).scrollIntoViewIfNeeded(); await shot(A, 't183-drawer');
  await A.click(btn); await wait(250); ok(/Share “Status” with the team\?/.test(await A.innerText('#shareview-backdrop')), 'asks first'); await shot(A, 't183-ask');
  await A.click('#shareview-backdrop .btn[data-no]'); await wait(200); ok(await views(A) === 'Status:personal', 'Cancel: still private');
  await A.click(btn); await wait(200); await A.keyboard.press('Escape'); await wait(200); ok(!(await A.isVisible('#shareview-title')) && await A.isVisible(btn), 'Escape closes only the question');
  // With a change that isn't saved yet: it goes along
  await A.evaluate(() => { window.__gone = 0; const st = window.TreeFlowApp; setInterval(() => { if (!st.getState().views.some(v => v.name === 'Status')) window.__gone++; }, 5); });
  await A.selectOption('#sort-by', { index: 2 }); const sort = await A.inputValue('#sort-by');
  await A.click(btn); await wait(200); await A.click('#btn-shareview-yes');
  ok(await until(async () => await views(B) === 'Status:team'), 'Share: the member gets it'); await wait(500);
  ok(await B.evaluate((s) => window.TreeFlowApp.getState().views.find(v => v.name === 'Status').sortBy === s, sort), 'with the filters on screen');
  ok(await views(A) === 'Status:team' && await A.evaluate(() => window.__gone === 0 && window.TreeFlowApp.getState().views.find(v => v.name === 'Status').id === window.TreeFlowApp.getState().activeViewId), 'the same view, never gone from the screen');
  ok(await A.isHidden(btn) && /Save for team/.test(await A.innerText('#btn-drawer-update-view')), 'from now on it saves for the team straight away');
  await A.click('#btn-close-drawer'); await wait(200); ok(!/🔒/.test(await A.textContent('#views-bar .view-chip:has-text("Status")')), 'no lock on it any more');
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.viewsLoaded.personal && window.__tfTeam.viewsLoaded.team)); await wait(700);
  ok(await views(A) === 'Status:team' && await A.evaluate(() => window.__tfTeam.personalViews.length === 0), 'after a reload: one, no private copy left');
  // And private again
  const link = '#drawer-scope-note [data-unshare]', id = await A.evaluate(() => window.TreeFlowApp.getState().views.find(v => v.name === 'Status').id), order = (p) => p.$$eval('#views-bar .view-chip', l => l.map(x => x.textContent.replace(/[🔒\s]/gu, '')).join());
  await A.click('#views-bar .view-chip:has-text("Status")'); await B.click('#mode-execute'); await wait(150); await B.click('#views-bar .view-chip:has-text("Status")'); await wait(200);
  const row = await order(A); await A.click('#btn-toggle-drawer'); await wait(200); ok(await A.innerText(link) === '🔒 Make private', 'the link on a team view'); await A.locator(link).scrollIntoViewIfNeeded(); await shot(A, 't183-private');
  await B.click('#btn-toggle-drawer'); await wait(200); ok(!(await B.locator(link).count()), 'a member has no such link'); await B.click('#btn-close-drawer');
  await A.click(link); await wait(200); ok(/Make “Status” private\?.*It will disappear for your team/s.test(await A.innerText('#shareview-backdrop')), 'asks first'); await shot(A, 't183-private-ask');
  await A.click('#shareview-backdrop .btn[data-no]'); await wait(200); ok(await views(A) === 'Status:team', 'Cancel: still shared');
  await A.click(link); await wait(200); await A.click('#btn-shareview-yes'); ok(await until(async () => await views(B) === ''), 'gone for the member'); await wait(600);
  ok(await B.evaluate((i) => { const s = window.TreeFlowApp.getState(); return s.activeViewId !== i && s.views.some(v => v.id === s.activeViewId) && s.tasks.length === 1; }, id) && await B.isVisible('#task-output .task-row'), 'who had it open is in another view, with the tasks');
  ok(await views(A) === 'Status:personal' && await A.evaluate((i) => window.TreeFlowApp.getState().activeViewId === i, id) && await order(A) === row, 'the owner keeps it, open and in its place: ' + await order(A)); ok(/is private again/.test(await A.innerText('#toast')), await A.innerText('#toast'));
  await A.click('#btn-close-drawer'); await wait(200); ok(/🔒/.test(await A.textContent('#views-bar .view-chip:has-text("Status")')), 'the lock is back'); ok(await A.evaluate(() => document.querySelector('#views-bar .view-chip.active').getBoundingClientRect().right <= document.getElementById('views-bar').getBoundingClientRect().right + 1), 'and in sight'); await shot(A, 't183-private-done');
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.viewsLoaded.personal && window.__tfTeam.viewsLoaded.team)); await wait(700);
  ok(await views(A) === 'Status:personal' && await A.evaluate((s) => window.__tfTeam.teamViews.filter(v => !v.forBuiltin).length === 0 && window.TreeFlowApp.getState().views.find(v => v.name === 'Status').sortBy === s, sort), 'after a reload: one, private, same filters');
  await A.click('#mode-execute').catch(() => {}); await wait(150); await A.click('#views-bar .view-chip:has-text("Status")'); await A.click('#btn-toggle-drawer'); await wait(200); await A.click(btn); await wait(200); ok(/Share “Status”/.test(await A.innerText('#shareview-backdrop')) && await A.innerText('#btn-shareview-yes') === 'Share', 'and it can be shared again'); await A.click('#btn-shareview-yes'); ok(await until(async () => await views(B) === 'Status:team'), 'shared again'); await A.click('#btn-close-drawer');
  await A.click('#views-bar .view-chip:has-text("Timeline")'); await A.click('#btn-toggle-drawer'); await wait(200); ok(!(await A.locator(link).count()), 'not on built-in views'); await A.click('#btn-close-drawer');
  // Plan
  await A.click('#mode-plan').catch(() => {}); await wait(200); await A.click('#btn-toggle-drawer'); await wait(200); ok(await A.isVisible(btn), 'Plan has it too');
  await A.click(btn); await wait(250); ok(await A.isVisible('#saveview-name') && await A.isChecked('#saveview-scope input[value="team"]'), 'there it makes a new view, Team chosen'); await A.click('#btn-saveview-cancel');
  // Member
  await make(B, 'Mine'); await B.click('#btn-toggle-drawer'); await wait(200); ok(await views(B).then(v => /Mine:personal/.test(v)) && await B.isHidden(btn), "a member: no such button");
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
