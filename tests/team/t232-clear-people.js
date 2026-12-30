// "Clear all" beside Done in the people picker: unticks everyone, stays open, saves nothing until Done.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const task = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(x => x.id === id), id);
const chip = (title) => `#task-output .task-row:has(.task-title-btn:text-is("${title}")) [data-quick="assign"]`;
const CLEAR = '#pick-backdrop.open .pick-link:text-is("Clear all")', DONE = '#pick-backdrop.open .pick-link:text-matches("^Done")';
const ticked = (p) => p.$$eval('#pick-backdrop.open .pick-item.sel .pick-name', e => e.map(x => x.textContent.trim()).join());
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const T = (id, title, x) => ({ id, title, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), ...x });
    st.tasks.push(T('S', 'Shared job', { assigneeUids: [a.ua, a.ub] }), T('N', 'Free job'));`, { ua, ub });
  await until(async () => (await task(B, 'S')) && (await task(B, 'N')));

  // Both ticked: Clear all sits on the same line as Done
  await A.tap(chip('Shared job')); await wait(250);
  await A.locator(CLEAR).scrollIntoViewIfNeeded(); await shot(A, 'clear-people');
  const d = await A.locator(DONE).boundingBox(), c = await A.locator(CLEAR).boundingBox();
  ok(Math.abs(d.y - c.y) < 2 && c.x >= d.x + d.width + 12, 'beside Done, with room between');
  await A.tap(CLEAR); await wait(200);
  ok(await ticked(A) === 'Nobody', 'nobody ticked, list still open: ' + await ticked(A));
  ok(!(await A.isVisible(CLEAR)) && (await A.textContent(DONE)) === 'Done', 'nothing left to clear: only Done');
  await shot(A, 'clear-people-after');
  // Closed without Done: nothing changed
  await A.tap('#pick-backdrop [aria-label="Close"]'); await wait(200);
  ok(((await task(A, 'S')).assigneeUids || []).length === 2, '✕ keeps the two people');
  // Clear, pick one, Done
  await A.tap(chip('Shared job')); await wait(200); await A.tap(CLEAR); await wait(150);
  await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150); await A.tap(DONE); await wait(300);
  const s = await task(A, 'S'); ok(s.assigneeUid === ub && !(s.assigneeUids || []).length, 'only Dev now');
  // Clear, Done: nobody
  await A.tap(chip('Shared job')); await wait(200); await A.tap(CLEAR); await wait(150); await A.tap(DONE); await wait(300);
  const e = await task(A, 'S'); ok(!e.assigneeUid && !(e.assigneeUids || []).length, 'Clear all and Done: nobody');
  // Nobody ticked from the start: no Clear all
  await A.tap(chip('Free job')); await wait(200); ok(await A.isVisible(DONE) && !(await A.isVisible(CLEAR)), 'nobody ticked: not shown');
  await A.tap('#pick-backdrop [aria-label="Close"]'); await wait(150);

  // In a new task's box
  await A.tap('#fab-add-task'); await wait(250); await A.fill('#task-title-input', 'New job'); await A.tap('#sheet-assign-chip'); await wait(250);
  for (const n of ['Olivia Owner', 'Dev Eloper']) if (!(await ticked(A)).includes(n)) { await A.tap(`#pick-backdrop .pick-item:has-text("${n}")`); await wait(150); }
  await A.tap(CLEAR); await wait(150); await A.tap(DONE); await wait(200); await A.tap('#btn-save-task'); await wait(300);
  const w = await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(x => x.title === 'New job'));
  ok(w && !w.assigneeUid && !(w.assigneeUids || []).length, 'new task: cleared too');

  // A teammate may not take others off, so no Clear all for them
  await local(A, `Object.assign(st.tasks.find(x => x.id === 'S'), { assigneeUids: [a.ua, a.ub], assigneeUid: null });`, { ua, ub });
  await until(async () => ((await task(B, 'S')).assigneeUids || []).length === 2); await wait(300);
  if (await B.locator(chip('Shared job')).count()) { await B.tap(chip('Shared job')); await wait(250); ok(await B.isVisible(DONE) && !(await B.isVisible(CLEAR)), 'teammate: no Clear all for other people'); }
  else ok(true, 'teammate: cannot open the picker here');
  // Computer size
  await A.tap(chip('Shared job')).catch(() => {}); await A.setViewportSize({ width: 1280, height: 800 }); await wait(300);
  ok(await A.isVisible(CLEAR), 'computer size: shown'); await A.locator(CLEAR).scrollIntoViewIfNeeded(); await shot(A, 'clear-people-desktop');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
