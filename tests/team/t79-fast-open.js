// Opening again on a device that was signed in: straight to the tasks, no loading screen.
const { chromium } = require('playwright');
const { ok, wait, until, local, gateText, twoPeople, done, URL } = require('./helpers');
const rows = (p) => p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()));

// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `const n = Date.now(); st.tasks.push({ id: 'x1', title: 'Write brief', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '' }, { id: 'x2', title: 'Call printer', parentId: null, completed: false, tagIds: [], createdAt: n + 1, dueDate: '' });`);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 2);
  ok(await A.evaluate(() => !!localStorage.getItem('treeflow_team_last')), 'device remembers it was signed in');

  // Reopen with team.js held back for 2.5s, like a slow connection
  let release; const held = new Promise(r => (release = r));
  await A.route('**/team.js', async (route) => { await held; route.continue().catch(() => {}); });
  await A.goto(URL, { waitUntil: 'domcontentloaded' });
  await wait(300);
  ok(!(await gateText(A)), 'no sign-in or loading screen on reopen');
  const r0 = await rows(A);
  ok(r0.includes('Write brief') && r0.includes('Call printer'), 'last-seen tasks show right away: ' + r0.join(', '));
  // A change before the team has reconnected is undone, with a note
  await A.locator('#task-output .task-row', { has: A.locator('.task-title-btn', { hasText: 'Write brief' }) }).locator('.task-checkbox').tap();
  await pickToggle(A);
  await wait(200);
  ok(!(await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Write brief').completed)), 'tick before reconnecting is undone');
  ok(/Still connecting/.test(await A.textContent('#toast')), 'and says why: ' + await A.textContent('#toast'));
  const t0 = Date.now(); release();
  ok(await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 8000), 'team reconnects underneath');
  console.log('   ready ' + (Date.now() - t0) + 'ms after team.js arrived');
  ok(!(await gateText(A)), 'still no loading screen');
  await A.locator('#task-output .task-row', { has: A.locator('.task-title-btn', { hasText: 'Write brief' }) }).locator('.task-checkbox').tap();
  await pickToggle(A);
  ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Write brief').completed)), 'after reconnecting, a tick syncs to the other device');

  // Signing out forgets it: the next open shows the sign-in screen
  await A.evaluate(() => window.__tfTeam.signOut());
  await until(async () => /Sign in/.test(await gateText(A)));
  ok(await A.evaluate(() => !localStorage.getItem('treeflow_team_last')), 'sign out forgets the device');
  await A.goto(URL); await wait(300);
  ok(await A.evaluate(() => document.body.classList.contains('team-gate')), 'after sign out, reopening covers the app');
  ok(await until(async () => /Sign in/.test(await gateText(A))), 'with the sign-in screen');

  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
