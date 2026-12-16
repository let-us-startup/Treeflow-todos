// Views bar: hold a view and drag it sideways to reorder; the order is kept after reload.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const names = () => p.$$eval('#views-bar .view-chip', e => e.map(x => x.firstChild.textContent.trim()));
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(200);
  await p.locator('#views-bar .view-chip').nth(2).tap(); await p.waitForTimeout(200);
  const before = await names();
  console.log('before:', before.join(' | '));
  const active0 = await p.$eval('#views-bar .view-chip.active', e => e.firstChild.textContent.trim());
  const box = async (i) => (await p.locator('#views-bar .view-chip').nth(i).boundingBox());
  const a = await box(0), c = await box(2);
  // hold the first view, then drag it past the third
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(500);
  ok(await p.$('#views-bar .view-chip.dragging') !== null, 'holding lifts the view');
  const steps = 10, tx = c.x + c.width - 4;
  for (let i = 1; i <= steps; i++) { await p.mouse.move(a.x + a.width / 2 + (tx - a.x - a.width / 2) * i / steps, a.y + a.height / 2); await p.waitForTimeout(16); }
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/views-drag.png') });
  await p.mouse.up(); await p.waitForTimeout(200);
  const after = await names();
  console.log('after:', after.join(' | '));
  ok(after[2] === before[0] && after[0] === before[1] && after[1] === before[2], 'first view moved to third place');
  ok(await p.$eval('#views-bar .view-chip.active', e => e.firstChild.textContent.trim()) === active0, 'dragging doesn\'t switch the view');
  await p.reload(); await p.waitForTimeout(300);
  ok(JSON.stringify(await names()) === JSON.stringify(after), 'order kept after reload');
  // quick tap still switches views
  await p.locator('#views-bar .view-chip').nth(1).tap(); await p.waitForTimeout(200);
  ok(await p.$eval('#views-bar .view-chip.active', e => e.firstChild.textContent.trim()) === after[1], 'a tap still opens the view');
  // a short swipe (scroll) doesn't start a drag
  const s = await box(0);
  await p.mouse.move(s.x + 10, s.y + 10); await p.mouse.down(); await p.mouse.move(s.x + 60, s.y + 10); await p.waitForTimeout(450); await p.mouse.up();
  ok(JSON.stringify(await names()) === JSON.stringify(after), 'moving right away is a scroll, not a drag');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
