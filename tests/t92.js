// Collapse All is hidden in plain flat lists (Flat) and in Activity, shown in the tree and in grouped lists.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const vis = () => p.isVisible('#list-more:has(#btn-expand-collapse-all:not([style*=none])) #btn-list-more');
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  ok(await vis(), 'Plan (tree): shown');
  await p.tap('#mode-recent'); await p.waitForTimeout(200);
  ok(!(await vis()), 'Activity: hidden');
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  ok(await vis(), 'Execute Timeline (grouped): shown');
  await p.evaluate(() => { const st = window.TreeFlowApp.getState(); st.flatView = true; st.groupByPrimary = 'none'; st.groupBySecondary = 'none'; window.TreeFlowApp.render(); });
  await p.waitForTimeout(150);
  ok(!(await vis()), 'a flat list without groups: hidden');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
