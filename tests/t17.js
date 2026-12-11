const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload();
  const st = () => p.evaluate(() => ({ show: document.getElementById('time-snackbar').classList.contains('show'), hint: document.getElementById('ts-hint').textContent, sel: String(getSelection()) }));
  await p.click('#fab-add-task'); await p.fill('#task-title-input', 'Water plants'); await p.click('#btn-save-task'); await p.waitForTimeout(300);
  console.log('shown:', JSON.stringify(await st()));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/ts-1.png') + '', clip: { x: 0, y: 560, width: 390, height: 140 } });
  await p.tap('.ts-label'); await p.waitForTimeout(200);
  console.log('after tap on "Add time?":', JSON.stringify(await st()));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/ts-2.png') + '', clip: { x: 0, y: 560, width: 390, height: 140 } });
  await p.waitForTimeout(8000);
  console.log('8s later, still paused:', JSON.stringify(await st()));
  await p.tap('.ts-hint'); await p.waitForTimeout(200);
  console.log('tap again:', JSON.stringify(await st()));
  await p.waitForTimeout(7500);
  console.log('after it runs out:', JSON.stringify(await st()));
  // chip still works while paused
  await p.click('#fab-add-task'); await p.fill('#task-title-input', 'Pay rent'); await p.click('#btn-save-task'); await p.waitForTimeout(300);
  await p.tap('.ts-label'); await p.tap('.ts-chip >> text=5m'); await p.waitForTimeout(200);
  console.log('chip while paused ->', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.title === 'Pay rent').tagIds), '| toast:', await p.textContent('#toast'));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
