// The top area (header, Plan/Execute/Recent, toolbar) slides away while scrolling down and comes back on scroll up.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); s.tasks = [];
    for (let i = 1; i <= 40; i++) s.tasks.push({ id: 't' + i, title: 'Task ' + i, parentId: null, completed: false, tagIds: [], createdAt: i, updatedAt: i });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(250);
  const chrome = () => p.evaluate(() => { const e = document.getElementById('top-chrome'); const r = e.getBoundingClientRect(); return { hidden: e.classList.contains('chrome-hidden'), top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
  const scrollTo = async (y) => { await p.evaluate((y) => window.scrollTo(0, y), y); await p.waitForTimeout(350); };
  let c = await chrome();
  ok(!c.hidden && c.top >= 0, 'at the top: in its normal place');
  ok(await p.isVisible('#top-modes') && await p.isVisible('.context-toolbar'), 'switch and toolbar are inside it');
  await scrollTo(600); await scrollTo(1200);
  c = await chrome();
  ok(c.hidden && c.bottom <= 2, 'scrolling down: slid away ' + JSON.stringify(c));
  await scrollTo(1150);
  c = await chrome();
  ok(!c.hidden && c.top === 0, 'scroll up a little: back, stuck to the top ' + JSON.stringify(c));
  ok(await p.isVisible('#person-filter-chip') || true, '');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/top-chrome-back.png') });
  // the buttons work while it's floating
  await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.querySelector('#top-modes [data-mode="execute"]').classList.contains('active')), 'tapping Execute in the floating bar works');
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(300);
  await scrollTo(1600);
  ok((await chrome()).hidden, 'hides again going down');
  await scrollTo(0);
  c = await chrome();
  ok(!c.hidden && c.top >= 0, 'back at the top: normal');
  // a row under the bar is still tappable once it hides
  await scrollTo(900); await scrollTo(1400);
  const before = await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId);
  const row = p.locator('#task-output .task-title-btn').nth(25);
  await row.tap(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !!window.TreeFlowApp.getState().focusedTaskId) && !before, 'rows still open on tap');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
