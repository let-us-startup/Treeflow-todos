// A group's switches in a team view: the owner's save applies to everyone; a member's stay on their own screen.
const { chromium } = require('playwright');
const { ok, wait, until, local, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `const n = Date.now(), iso = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const t = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n }, x);
    st.tasks.push(t('a', 'Today job', { dueDate: iso(0), estimateMin: 60 }), t('b', 'Someday job', { estimateMin: 1200 }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  const show = async (p) => { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; document.getElementById('mode-execute').click(); }); await wait(200); await p.locator('#views-bar .view-chip', { hasText: 'Deadlines' }).first().click(); await wait(250); };
  await show(A); await show(B);
  const head = (p) => p.locator('#task-output .group-header').filter({ hasText: 'No Due Date' }).first();
  const text = async (p) => (await head(p).locator('.group-head-counts').innerText()).replace(/\s+/g, ' ');
  const off = async (p) => { await head(p).locator('.group-menu-btn').click(); await wait(200); await p.click('#pick-backdrop .group-switch:has([data-opt="hours"])'); await wait(200); };
  await off(B); ok(/Only for you/.test(await B.textContent('#pick-backdrop .group-switch-note')), 'a member: only on their screen'); await B.click('#pick-backdrop .icon-btn');
  ok(!/20h/.test(await text(B)) && /20h/.test(await text(A)), 'their switch changes nothing for others');
  await show(B); await B.locator('#views-bar .view-chip', { hasText: 'Timeline' }).first().click(); await wait(200); await show(B); ok(/20h/.test(await text(B)), 'and goes when they reopen the view');
  await off(A); ok(/for the whole team/.test(await A.textContent('#pick-backdrop .group-switch-note')), 'the owner: kept for the whole team'); await A.click('#pick-backdrop .icon-btn');
  await A.evaluate(() => document.getElementById('btn-drawer-update-view').click());
  ok(await until(async () => !/20h/.test(await text(B))), 'saved by the owner: everyone gets it: ' + await text(B));
  await A.reload(); await wait(1500); await show(A); ok(await until(async () => !/20h/.test(await text(A))), 'and it stays after a refresh');
  // Count in the total: a member's stays on their own screen, the owner's is for everyone
  const sum = async (p) => (await p.evaluate(() => { const t = [...document.querySelectorAll('#view-total .view-total-n')].pop().textContent.replace(/\s+/g, ' ').replace(/^[^:]*: |🔒| left$/g, '').trim(); return t + (/·/.test(t) ? ' left' : ''); })), leave = async (p) => { await head(p).locator('.group-menu-btn').click(); await wait(200); await p.click('#pick-backdrop .group-switch:has([data-opt="total"])'); await wait(200); await p.click('#pick-backdrop .icon-btn'); };
  await A.evaluate(() => { const T = window.__tfTeam; return T.fb.updateDoc(T.teamRef, { 'settings.perms.devSeeAllDays': true }); }); await wait(500); // (t263: only the owner's, until they say otherwise)
  ok(await sum(A) === '2 tasks · 21h left' && await sum(B) === '2 tasks · 21h left', 'the total beside the member picker: ' + await sum(A)); await shot(A, 't240-team');
  await leave(B); ok(await sum(B) === '1 task · 1h left' && await sum(A) === '2 tasks · 21h left', 'left out by a member: only for them: ' + await sum(B));
  await show(B); await B.locator('#views-bar .view-chip', { hasText: 'Timeline' }).first().click(); await wait(200); await show(B); ok(await sum(B) === '2 tasks · 21h left', 'and back when they reopen the view');
  await leave(A); ok(await until(async () => await sum(B) === '1 task · 1h left'), 'left out by the owner: for everyone: ' + await sum(B)); await shot(A, 't240-team-out');
  ok(await A.locator('#view-total-set.on .only-me').count() === 1 && !(await B.isVisible('#list-more:has(#view-total-set:not([hidden]):not([style*=none])) #btn-list-more')) && await B.isVisible('#view-total'), 'the settings icon with its lock: only the owner; a member has the total'); await shot(B, 't241-member');
  await A.tap('#btn-list-more'); await shot(A, 't268-owner-menu'); const at = await A.locator('#view-total-set .only-me').boundingBox(); await A.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2); await wait(300); ok(/What counts in the total/.test(await A.innerText('#pick-backdrop')) && !(await A.isVisible('#only-me-backdrop.open')), 'a tap on it, also on the lock, opens the groups');
  await A.click('#pick-backdrop .icon-btn');
  await B.tap('#view-total'); await wait(300); const info = (await B.innerText('.total-info')).replace(/\s+/g, ' '); await shot(B, 't241-info');
  ok(/Today: 1 task · 1h left\./.test(info) && /Counted ✓ Today 1 task · 1h left/i.test(info) && /Not counted: no date 1/.test(info) && !(await B.locator('#pick-backdrop input').count()), 'a member taps the total: what is in it, nothing to change: ' + info);
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
