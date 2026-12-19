// Personal app (no team): no Team tab, and a stale "Team tab open" flag doesn't hide the tasks.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('treeflow_team_page', '1'); }); await p.reload(); await p.waitForTimeout(300);
  ok(!(await p.isVisible('#mode-team')), 'no Team tab');
  ok(await p.isVisible('#task-output') && await p.isVisible('#fab-add-task'), 'tasks and + still shown');
  ok(/active/.test(await p.getAttribute('#mode-plan', 'class')), 'Plan tab active');
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
