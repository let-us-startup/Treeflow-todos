// Tags panel on a phone: tapping Create / a tag while the keyboard is up must work even though the keyboard
// closing moves the sheet (simulated: the keyboard closes as soon as the search box loses focus).
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.addInitScript(() => {
    const fake = new EventTarget();
    fake.height = window.innerHeight; fake.offsetTop = 0; fake.width = window.innerWidth;
    Object.defineProperty(window, 'visualViewport', { get: () => fake });
    window.__kb = (h) => { fake.height = window.innerHeight - h; fake.dispatchEvent(new Event('resize')); };
    document.addEventListener('focusin', (e) => { if (e.target.matches('input[type=text], textarea')) window.__kb(330); });
    document.addEventListener('focusout', (e) => { if (e.target.matches('input[type=text], textarea')) { window.__kb(0); } });
  });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Kb test');
  await p.tap('#sheet-tags-chip'); await p.waitForTimeout(150);
  await p.tap('#group-options .tag-search'); await p.type('#group-options .tag-search', 'Feature 2'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.documentElement.classList.contains('kb-open')), 'keyboard up, sheet lifted');
  const box = await p.locator('#group-options .tag-create-btn').boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(400);
  const names = await p.evaluate(() => window.TreeFlowApp.getState().tagGroups.flatMap(g => g.tags.map(t => t.name)));
  ok(names.includes('Feature 2'), 'tap on Create creates the tag');
  ok(!(await p.evaluate(() => document.documentElement.classList.contains('kb-open'))), 'then the sheet settles back down');
  // Same for the sheet's own Create Task button while typing the title
  await p.tap('#task-title-input'); await p.waitForTimeout(400);
  const sb = await p.locator('#btn-save-task').boundingBox();
  await p.touchscreen.tap(sb.x + sb.width / 2, sb.y + sb.height / 2); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Kb test')), 'Create Task tapped with the keyboard up creates the task');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
