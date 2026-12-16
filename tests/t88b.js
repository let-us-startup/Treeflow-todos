// Views reorder with real touch events (long-press, then drag) — the bar must not scroll away instead.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(200);
  const names = () => p.$$eval('#views-bar .view-chip', e => e.map(x => x.firstChild.textContent.trim()));
  const before = await names();
  const cdp = await ctx.newCDPSession(p);
  const a = await p.locator('#views-bar .view-chip').nth(0).boundingBox(), c = await p.locator('#views-bar .view-chip').nth(2).boundingBox();
  const y = a.y + a.height / 2, x0 = a.x + a.width / 2, x1 = c.x + c.width - 4;
  const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', x0); await p.waitForTimeout(500);
  for (let i = 1; i <= 12; i++) { await touch('touchMove', x0 + (x1 - x0) * i / 12); await p.waitForTimeout(20); }
  await touch('touchEnd'); await p.waitForTimeout(300);
  const after = await names();
  console.log(before.join(' | '), '→', after.join(' | '));
  ok(after[2] === before[0], 'touch: hold and drag moves the view');
  await b.close(); process.exit(fails ? 1 : 0);
})();
