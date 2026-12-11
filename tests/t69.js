// Timer "How long?" dialog: 30s and 5m chips, custom time with seconds.
const { chromium, devices } = require('playwright');
const path = require('path');
const APP = 'file://' + path.resolve(__dirname, '../public/index.html');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.tasks = [{ id: 'n', title: 'Treeflow features', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: '' }];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  const bar = () => p.evaluate(() => `${document.getElementById('tb-time').textContent} | ${document.getElementById('tb-sub').textContent}`);
  const open = async () => { await p.tap('.task-title-btn:text-is("Treeflow features")'); await p.waitForTimeout(120); await p.tap('#focused-root-timer-btn'); await p.waitForTimeout(120); };
  const stop = async () => { await p.tap('#tb-stop'); await p.waitForTimeout(100); await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(100); };
  await open();
  console.log('chips:', await p.$$eval('#td-actions > button', e => e.map(x => x.textContent).join(', ')));
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/timer-pick.png') });
  await p.click('#td-actions button:text-is("30s")'); await p.waitForTimeout(100);
  console.log('30s chip ->', await bar(), '| toast:', await p.textContent('#toast')); await stop();
  await open(); await p.click('#td-actions button:text-is("5m")'); await p.waitForTimeout(100);
  console.log('5m chip ->', await bar()); await stop();
  for (const v of ['90s', '2m 30s', '2:30', '45 sec', '1h 5m', '10', 'abc', '3s']) {
    await open();
    await p.fill('.td-custom input', v); await p.click('.td-custom button'); await p.waitForTimeout(100);
    const isOpen = await p.evaluate(() => document.getElementById('timer-dialog').classList.contains('open'));
    if (isOpen) { console.log(`custom "${v}" -> stays open: ${await p.textContent('.td-error')}`); await p.click('#td-actions button:text-is("Cancel")'); await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(100); }
    else { console.log(`custom "${v}" ->`, await bar()); await stop(); }
  }
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
