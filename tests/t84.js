// Task sheet stays above the on-screen keyboard: the Create button is visible while typing.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  // Fake visualViewport so we can "open" a keyboard the way iOS does (layout viewport unchanged).
  await p.addInitScript(() => {
    const fake = new EventTarget();
    fake.height = window.innerHeight; fake.offsetTop = 0; fake.width = window.innerWidth;
    Object.defineProperty(window, 'visualViewport', { get: () => fake });
    window.__kb = (h, top = 0) => { fake.height = window.innerHeight - h - top; fake.offsetTop = top; fake.dispatchEvent(new Event('resize')); };
  });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#fab-add-task'); await p.waitForTimeout(300);
  const vis = () => p.evaluate(() => { const r = document.getElementById('btn-save-task').getBoundingClientRect(); const v = window.visualViewport; return { bottom: r.bottom, top: r.top, visTop: v.offsetTop, visBottom: v.offsetTop + v.height }; });
  await p.evaluate(() => window.__kb(336)); await p.waitForTimeout(100);
  let v = await vis();
  ok(v.bottom <= v.visBottom && v.top >= v.visTop, `Create visible above keyboard (${Math.round(v.top)}-${Math.round(v.bottom)} within ${v.visTop}-${v.visBottom})`);
  const sheetTop = await p.evaluate(() => document.getElementById('task-sheet').getBoundingClientRect().top);
  ok(sheetTop >= 0, 'sheet top on screen: ' + Math.round(sheetTop));
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/sheet-keyboard.png') });
  // iOS also scrolls the visual viewport
  await p.evaluate(() => window.__kb(336, 40)); await p.waitForTimeout(100);
  v = await vis();
  ok(v.bottom <= v.visBottom && v.top >= v.visTop, 'still visible when the page is scrolled by the keyboard');
  await p.evaluate(() => window.__kb(0)); await p.waitForTimeout(100);
  ok(!(await p.evaluate(() => document.documentElement.classList.contains('kb-open'))), 'back to normal when keyboard closes');
  const bottomGap = await p.evaluate(() => innerHeight - document.getElementById('task-sheet').getBoundingClientRect().bottom);
  ok(Math.abs(bottomGap) < 1, 'sheet sits on the bottom again');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
