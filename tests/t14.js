const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  // Set up before each load (not by editing storage between loads, which raced). This test covers the optional "Hide completed tasks (incl. parents…)" filter, which is now off by default.
  await p.addInitScript(() => { try { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); if (s) { s.hideDoneParents = true; s.keepDoneParentsV1 = true; (s.tasks || []).forEach(t => { if (t.id === 't-product-sub2' || t.id === 't-comms') t.completed = true; }); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); } } catch (_) {} });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.tasks.find(t => t.id === 't-product-sub2').completed = true; s.tasks.find(t => t.id === 't-comms').completed = true;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  const count = () => p.$$eval('#task-output .task-row', r => r.length);
  const ticked = () => p.$$eval('#task-output .task-checkbox.checked', r => r.length);
  // Focus
  await p.click('#mode-execute').then(() => p.click('#views-bar >> text=By Time')); await p.waitForTimeout(100);
  const f0 = await count(); await p.click('#hidden-done-note'); await p.waitForTimeout(200);
  const f1 = await count(), t1 = await ticked();
  await p.click('#btn-list-more'); await p.click('#btn-expand-collapse-all'); await p.waitForTimeout(100);
  if ((await p.textContent('#btn-expand-collapse-all')).includes('Expand')) { await p.click('#btn-list-more'); await p.click('#btn-expand-collapse-all'); await p.waitForTimeout(100); }
  await p.evaluate(() => document.querySelector('.group-section').scrollIntoView());
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/focus-show-completed.png') + '' });
  console.log('Launch badges:', await p.$eval('#task-output .task-row:has-text("Launch TreeFlow") .task-meta-line', e => e.textContent.replace(/\s+/g,' ').trim()));
  await p.click('#hidden-done-note'); await p.waitForTimeout(200);
  console.log(`Focus: rows ${f0} -> Show ${f1} (${t1} ticked) -> Hide ${await count()} (${await ticked()} ticked)`);
  // All Tasks (tree)
  await p.click('#mode-plan'); await p.waitForTimeout(100);
  const a0 = await count(); await p.click('#hidden-done-note'); await p.waitForTimeout(200);
  const a1 = await count(), at = await ticked();
  const tree = await p.$$eval('.task-row:has-text("Launch TreeFlow") ~ .task-children .task-row .task-title-btn', e => e.map(x => x.textContent.slice(0,20)));
  await p.click('#hidden-done-note'); await p.waitForTimeout(200);
  console.log(`All Tasks: rows ${a0} -> Show ${a1} (${at} ticked, Launch subtasks nested: ${JSON.stringify(tree)}) -> Hide ${await count()}`);
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
