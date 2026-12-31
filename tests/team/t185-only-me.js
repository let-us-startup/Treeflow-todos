// 🔒 = only you see it. A tap says so, and the owner can make it visible for everyone (after "Are you sure").
// Also: with tasks in Priority, every other group is closed when the app starts afresh.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, lettingFilter, done } = require('./helpers');
const box = '#only-me-backdrop';
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  await local(A, `const n = Date.now(), d = new Date(), iso = (k) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
    [['a', 'Late', -2], ['b', 'Now', 0], ['c', 'Next', 1]].forEach(([id, title, k], i) => st.tasks.push({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n + i, dueDate: iso(k) }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  // Members who can't change priorities can't be given Do it now
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; window.TreeFlowApp.render(); document.querySelector('#task-output .task-row[data-task-id="b"] .prio-action').click(); }); await wait(150); await A.tap('.prio-menu [data-only-me]'); await wait(150); ok(/Only you set the priority order/.test(await A.innerText('#only-me-backdrop')) && !(await A.$('#only-me-backdrop .only-me-share')), 'not to share while only the owner sets priorities'); await A.tap('#only-me-backdrop [aria-label="Close"]');
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devReorderPrio': true })); await until(() => B.evaluate(() => window.__tfTeam.perm('devReorderPrio')));
  for (const p of [A, B]) { await p.evaluate(() => { const st = window.TreeFlowApp.getState(); st.personFilter = null; window.TreeFlowApp.render(); }); await p.click('#mode-execute'); await wait(150); await p.click('#views-bar .view-chip:has-text("Timeline")'); await wait(250); }
  const star = async (p, id) => { await p.evaluate((id) => { const b = document.querySelector(`#task-output .task-row[data-task-id="${id}"] .prio-action`); b.scrollIntoView({ block: 'center' }); b.click(); }, id); await wait(150); return p.innerText('.prio-menu'); };
  ok(!/Do it now/.test(await star(B, 'b')) && /Add to Priority/.test(await B.innerText('.prio-menu')), 'member: no Do it now, Priority stays'); await B.keyboard.press('Escape');
  ok(/Do it now[\s\S]*🔒/.test(await star(A, 'b')), 'owner: with 🔒'); await shot(A, 't185-menu');
  await A.tap('.prio-menu [data-only-me]'); await wait(200);
  ok(/Only visible to you/.test(await A.innerText(box)) && /doesn't see “Do it now”/.test(await A.innerText(box)) && !(await A.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.priority || t.priorityRank))), 'the 🔒 explains, and does nothing to the task'); await shot(A, 't185-box');
  await A.tap(box + ' .only-me-share'); await wait(150); ok(/Make “Do it now” visible for everyone\?/.test(await A.innerText(box)), 'asks if you are sure'); await shot(A, 't185-sure');
  await A.tap(box + ' .only-me-no'); await wait(150); ok(!(await A.isVisible(box)) && !/Do it now/.test(await star(B, 'b')), 'Cancel: nothing changes'); await B.keyboard.press('Escape');
  // In the task box
  const chip = async (p) => { await p.click('#fab-add-task'); await wait(300); await p.fill('#task-title-input', 'X'); await p.click('#sheet-chips .prop-chip:has-text("Priority")'); await wait(150); return p.innerText('#task-sheet'); };
  ok(/Do it now🔒|Do it now\s*🔒/.test(await chip(A)), 'task box: the same 🔒'); ok(!/Do it now/.test(await chip(B)), 'member: not there either');
  await A.tap('#task-sheet [data-only-me]'); await wait(150); await A.tap(box + ' .only-me-share'); await wait(100); await A.tap(box + ' .only-me-yes'); await wait(200);
  ok(/Do it now/.test(await A.innerText('#task-sheet')) && !(await A.$('#task-sheet [data-only-me]')), 'Yes: the 🔒 is gone at once');
  for (const p of [A, B]) { await p.fill('#task-title-input', ''); await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(250); }
  ok(await until(async () => { const t = await star(B, 'b'); await B.keyboard.press('Escape'); return /Do it now/.test(t) && !/🔒/.test(t); }), 'the member has it now, without 🔒');
  // Back again in the settings
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devDoNow': false, 'settings.perms.devSeeTeam': false }));
  ok(await until(async () => { const t = await star(B, 'b'); await B.keyboard.press('Escape'); return !/Do it now/.test(t); }), 'switched off again');
  // The Team tab
  ok(await until(() => B.isHidden('#mode-team')) && await until(async () => /🔒/.test(await A.textContent('#mode-team'))), 'Team tab hidden from members: 🔒 on yours');
  await shot(A, 't185-tab'); await A.tap('#mode-team [data-only-me]'); await wait(150); ok(await A.isVisible(box) && !(await A.evaluate(() => document.body.classList.contains('team-page-on'))), 'the 🔒 there does not open the tab');
  await A.tap(box + ' .only-me-share'); await A.tap(box + ' .only-me-yes'); ok(await until(() => B.isVisible('#mode-team')) && await until(async () => !/🔒/.test(await A.textContent('#mode-team'))), 'members see the tab again');
  // Overall
  const overall = (p) => p.evaluate(() => (document.querySelector('#pick-backdrop .seg4') || {}).textContent || '');
  const people = async (p) => { await p.evaluate(() => document.querySelector('#task-output .task-row[data-task-id="b"] [data-quick="assign"], #task-output .task-row[data-task-id="b"] .assign-chip').click()); await wait(250); };
  await people(A); ok(/^Overall🔒/.test(await overall(A)), 'Overall has it: ' + (await overall(A)).slice(0, 20)); await A.tap('#pick-backdrop [data-only-me]'); await wait(150); ok(/“Overall”/.test(await A.innerText(box)) && await A.evaluate(() => { const r = document.querySelector('#only-me-backdrop .modal').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + 20).closest('#only-me-backdrop'); }), 'above the people box');
  await A.tap(box + ' .only-me-share'); await A.tap(box + ' .only-me-yes'); await wait(500); await people(B); ok(await until(async () => /^Overall/.test(await overall(B))), 'members see Overall'); for (const p of [A, B]) { await p.evaluate(() => document.getElementById('pick-backdrop').click()); await wait(200); }
  // Views
  const save = async (p, name) => { await p.click('#btn-toggle-drawer'); await wait(200); await p.click('#btn-drawer-save-view'); await wait(200); await p.fill('#saveview-name', name); if (await p.isVisible('#saveview-scope')) await p.click('#saveview-scope label:has-text("Only me")'); await p.click('#btn-saveview-confirm'); await wait(500); };
  await save(A, 'Mine'); await A.click('#views-bar .view-chip:has-text("Timeline")'); await wait(200);
  await A.tap('#views-bar .view-chip:has-text("Mine") [data-only-me]'); await wait(200); ok(/“Mine”/.test(await A.innerText(box)) && await A.evaluate(() => window.TreeFlowApp.getState().activeViewId === 'view-timeline'), 'on a view: opens the box, not the view');
  await A.tap(box + ' .only-me-share'); await A.tap(box + ' .only-me-yes'); ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().views.some(v => v.name === 'Mine' && v.scope === 'team'))) && !/🔒/.test(await A.textContent('#views-bar .view-chip:has-text("Mine")')), 'the team has the view');
  await save(B, 'Hers'); await B.tap('#views-bar .view-chip:has-text("Hers") [data-only-me]'); await wait(200); ok(/Only visible to you/.test(await B.innerText(box)) && !(await B.$(box + ' .only-me-share')), "a member's own: explained, no button"); await B.keyboard.press('Escape'); await wait(150); ok(!(await B.isVisible(box)), 'Escape closes');
  await A.click('#mode-plan'); await wait(150); await A.click('#btn-toggle-drawer'); await wait(200); await A.tap('#drawer-scope-note [data-only-me]'); await wait(150); ok(/your own screen/.test(await A.innerText(box)) && !(await A.$(box + ' .only-me-share')), 'Plan: only explains'); await A.tap(box + ' .icon-btn'); await A.click('#btn-close-drawer'); await wait(150);
  // Start: the groups
  // (the reminder to pick a goal stays open)
  const open = (p) => p.$$eval('#task-output .group-section:not(.later-group) > .group-header, #task-output .group-section:not(.later-group) > .group-head-row .group-header', e => e.filter(h => !h.parentElement.closest(".group-body") && !h.parentElement.querySelector(".goal-hints")).map(h => h.textContent.trim().split(/\s/)[0] + (h.getAttribute('aria-expanded') === 'true' || !h.querySelector('.group-chevron.collapsed') ? '+' : '-')).join(' '));
  const again = async (p) => { await p.evaluate(() => localStorage.setItem('test_by_hand', '1')); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.viewsLoaded.personal)); await wait(1200); await p.evaluate(() => { const st = window.TreeFlowApp.getState(); st.personFilter = null; window.TreeFlowApp.render(); }); await wait(200); };
  await A.click('#mode-execute'); await wait(150); await local(A, `const v = st.views.find(v => v.id === 'view-timeline'); v.showPriority = true; st.showPriority = true;`); await wait(700);
  await again(A); ok(/\+/.test(await open(A)), 'nothing in Priority: as before: ' + await open(A));
  await star(A, 'a'); await A.click('.prio-menu >> text=Add to Priority'); await wait(500); ok(/\+/.test(await open(A)), 'adding one closes nothing');
  await again(A); ok(!/\+/.test(await open(A)) && /-/.test(await open(A)) && await A.isVisible('#prio-lane .task-row'), 'started afresh: all closed: ' + await open(A)); await shot(A, 't185-start');
  await A.locator('#task-output .group-header:has-text("Today")').first().tap(); await wait(200); ok(/Today\+/.test(await open(A)), 'a tap opens one: ' + await open(A));
  await A.evaluate(() => window.TreeFlowApp.render()); await wait(150); ok(/Today\+/.test(await open(A)), 'and it stays');
  await A.click('#views-bar .view-chip:has-text("Deadlines")'); await wait(200); await A.click('#views-bar .view-chip:has-text("Timeline")'); await wait(200); ok(/\+/.test(await open(A)), 'choosing a view yourself: as before');
  await again(B); ok(!/\+/.test(await open(B)), 'the same for a member: ' + await open(B));
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
