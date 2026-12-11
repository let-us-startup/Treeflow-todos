const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const vis = () => p.$eval('#task-count-pill', e => e.offsetParent !== null ? e.textContent : '(hidden)');
  console.log('root:', await vis());
  await p.tap('#task-output .task-title-btn >> nth=0'); await p.waitForTimeout(150);
  console.log('drilled in:', await vis());
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(150);
  console.log('back at root:', await vis());
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
