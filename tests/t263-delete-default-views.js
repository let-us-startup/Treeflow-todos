// Timeline, By Time and Deadlines can be deleted (Filters > Delete view) and brought back (Undo, or the box of +).
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })).newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  const chips = () => p.$$eval('#views-bar .view-chip', l => l.map(c => c.textContent + (c.classList.contains('active') ? '*' : '')).join()), shot = (n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/' + n + '.png') });
  const open = async () => { if (!(await p.isVisible('#btn-drawer-delete-view'))) await p.tap('#btn-toggle-drawer'); };
  const del = async () => { await open(); await p.tap('#btn-drawer-delete-view'); await p.tap('#btn-drawer-delete-view'); };
  const close = () => p.tap('#btn-close-drawer'), toast = () => p.textContent('#toast');
  await p.tap('#btn-toggle-drawer'); ok(await p.isHidden('#btn-drawer-delete-view'), 'Plan itself has no Delete'); await close();
  await p.tap('#mode-execute'); ok(await chips() === 'Timeline*,By Time,Deadlines', 'all three: ' + await chips());
  await open(); ok(await p.isVisible('#btn-drawer-delete-view') && await p.isHidden('#view-name-form'), 'Timeline: Delete, but no Rename'); await p.locator('#btn-drawer-delete-view').scrollIntoViewIfNeeded(); await shot('t263-filters');
  await del(); ok(/“Timeline” deleted Undo/.test(await toast()), 'says so, with Undo: ' + await toast()); await shot('t263-deleted');
  ok(await chips() === 'By Time*,Deadlines', 'the next view opens: ' + await chips());
  await p.tap('#toast .toast-undo'); ok(await chips() === 'Timeline*,By Time,Deadlines', 'Undo brings it back, in its place');
  await del(); await close(); await p.reload(); await p.tap('#mode-plan'); await p.tap('#mode-execute'); ok(await chips() === 'By Time*,Deadlines', 'still gone after a reload, Execute opens the first: ' + await chips());
  await p.locator('#task-output .task-title-btn').first().tap(); await p.waitForTimeout(150); ok(/Tree\*/.test(await chips()), 'a task opens'); await p.locator('#breadcrumbs .crumb-btn').first().tap(); await p.waitForTimeout(150); ok(await chips() === 'By Time*,Deadlines', 'and back');
  await del(); ok(await chips() === 'Deadlines*', 'By Time too'); await open(); await p.tap('#btn-drawer-delete-view');
  ok(/“Deadlines” is the last view\. Make another/.test(await toast()) && await chips() === 'Deadlines*', 'the last one stays: ' + await toast()); await close();
  await p.tap('#btn-save-view'); ok(await p.$$eval('#gone-views button', l => l.map(x => x.textContent).join()) === 'Timeline,By Time', '+ lists the deleted ones'); await shot('t263-bring-back');
  await p.tap('#gone-views button:text-is("Timeline")'); ok(await p.isHidden('#saveview-form') && await chips() === 'Timeline*,Deadlines' && /is back/.test(await toast()), 'a tap brings it back and opens it');
  await p.tap('#btn-save-view'); await p.fill('#saveview-name', 'By Time'); await p.tap('#btn-saveview-confirm'); ok(await chips() === 'Timeline,Deadlines,By Time*', 'the name of a deleted one is free');
  await p.tap('#btn-save-view'); await p.tap('#gone-views button'); ok(/already a view called/.test(await toast()) && await chips() === 'Timeline,Deadlines,By Time*', 'not two with one name');
  await del(); ok(await chips() === 'Timeline*,Deadlines', 'your own view: deleted as before'); await p.tap('#toast .toast-undo'); ok(await chips() === 'Timeline,Deadlines,By Time*', 'and Undo works for it too'); await close();
  ok(!errs.length, 'errors: ' + (errs.join() || 'none')); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
