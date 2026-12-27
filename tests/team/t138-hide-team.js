// Team settings → "Members can see the Team tab": off hides Team and Workload from members, never from the owner.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ub = await uidOf(B);
  await local(A, `st.tasks.push({ id: 'x', title: 'One', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: '', assigneeUid: a });`, ub);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 1));
  const tab = (p) => p.isVisible('#mode-team');
  const menu = async (p) => { await p.click('#btn-more'); await wait(150); const v = await p.isVisible('[data-team="workload"]'); await p.keyboard.press('Escape'); await p.evaluate(() => document.getElementById('more-menu').classList.remove('open')); return v; };
  const footer = async (p) => { await p.click('#person-filter-chip'); await wait(200); const v = /Open Workload/.test(await p.innerText('#pick-backdrop')); await p.click('#pick-backdrop .pick-item >> nth=0'); await wait(200); return v; };
  const flip = async () => { await A.click('#btn-more'); await wait(150); await A.click('#team-menu-items [data-team="settings"]'); await wait(300); await A.click('.switch:has([data-k="perms.devSeeTeam"])'); await wait(300); };
  const closeSettings = async () => { await A.evaluate(() => document.getElementById('team-settings-modal').classList.remove('open')); await wait(100); };
  // a team saved before this setting existed
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devSeeTeam': window.__tfTeam.fb.deleteField ? window.__tfTeam.fb.deleteField() : true })); await wait(400);
  ok(await tab(A) && await tab(B) && await menu(B) && await footer(B), 'everyone sees it until the owner turns it off');
  await B.click('#mode-team'); await wait(250);
  ok(await B.isVisible('#team-page'), 'member is on the Team page');
  await flip(); await shot(A, 'hide-team'); await closeSettings();
  ok(await until(async () => !(await tab(B))), 'off: the tab goes away for the member');
  ok(await B.isVisible('#task-output') && !(await B.isVisible('#team-page')), 'and they are back on their tasks');
  ok(await B.$eval('#top-modes', e => !!e.querySelector('.mode-btn.active:not([hidden])')), 'another tab is marked as open');
  await shot(B, 'hide-team-member');
  ok(!(await menu(B)) && !(await footer(B)), 'no Workload in the menu or the person list');
  await B.evaluate(() => window.TreeFlowApp.openWorkload()); await wait(150);
  ok(!(await B.isVisible('#team-page')), 'no other way in');
  await B.reload(); await until(() => B.evaluate(() => !!(window.__tfTeam && window.__tfTeam.ready)).catch(() => false)); await wait(400);
  ok(!(await tab(B)) && await B.isVisible('#task-output'), 'still hidden after a reload');
  ok(await tab(A) && await menu(A), 'the owner still has it');
  await A.click('#mode-team'); await wait(250); ok(await A.isVisible('#team-page'), 'and can open it'); 
  await flip(); await closeSettings();
  ok(await until(() => tab(B)), 'on again: back for the member');
  ok(await B.isVisible('#task-output') && !(await B.isVisible('#team-page')), 'without moving them off their tasks');
  A.errs = A.errs.filter(e => !/404/.test(e)); done(A, B); // (no server part here: Running cost can't load)
})().catch(e => { console.error(e); process.exit(1); });
