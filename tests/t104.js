// Collapse/Expand all is an icon button; its label (for screen readers and the long-press tooltip) flips with the state.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(300);
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(200);
  const btn = '#btn-expand-collapse-all';
  ok((await p.textContent(btn)).trim() === '' && await p.$(btn + ' svg'), 'icon only, no text');
  const box = await p.locator(btn).boundingBox();
  ok(box.width <= 34, 'small square button: ' + Math.round(box.width) + 'px');
  ok(await p.getAttribute(btn, 'aria-label') === 'Collapse all', 'labelled Collapse all');
  const rows = () => p.$$eval('#task-output .task-row', r => r.filter(x => x.offsetParent).length);
  const before = await rows();
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/collapse-icon.png') });
  await p.tap(btn); await p.waitForTimeout(250);
  ok(await rows() < before, 'tap collapses: ' + before + ' -> ' + await rows());
  ok(await p.getAttribute(btn, 'aria-label') === 'Expand all', 'now labelled Expand all');
  await p.tap(btn); await p.waitForTimeout(250);
  ok(await rows() === before && await p.getAttribute(btn, 'aria-label') === 'Collapse all', 'tap again expands');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
