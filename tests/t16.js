const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks.forEach(t => t.prioRank = null); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.click('#mode-execute').then(() => p.click('#views-bar >> text=By Time')); await p.waitForTimeout(150);
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/qa-1.png') + '' });
  const chips = () => p.$$eval('#sheet-chips .prop-chip', c => c.map(x => x.textContent.replace(/\s+/g,' ').trim() + (x.className.includes('prio-on')||x.className.includes(' set')?'*':'')).join(' | '));
  // 1. empty Priority -> Add priority task
  await p.click('.prio-empty-add'); await p.waitForTimeout(250);
  console.log('1 sheet chips:', await chips());
  await p.fill('#task-title-input', 'Call the bank'); await p.click('#btn-save-task'); await p.waitForTimeout(250); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); } await p.click('#ts-dismiss').catch(()=>{});
  console.log('  lane:', await p.$$eval('#prio-lane .task-row .task-title-btn', e => e.map(x => x.textContent).join(' / ')));
  // 2. Priority header +
  await p.click('#prio-lane .prio-add-btn'); await p.waitForTimeout(250);
  console.log('2 header + chips:', await chips()); await p.keyboard.press('Escape');
  // 3. group + on 30m
  await p.click('.group-head-row:has-text("30m") .group-add-btn'); await p.waitForTimeout(250);
  console.log('3 30m + chips:', await chips());
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/qa-2.png') + '' });
  await p.fill('#task-title-input', 'Reply to Sam'); await p.click('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  console.log('  time suggestion shown?', await p.evaluate(() => document.getElementById('time-snackbar').classList.contains('show')));
  const sec = p.locator('#task-output > .group-section:has(.group-header:has-text("30m"))');
  if (await sec.locator('.group-body.collapsed').count()) await sec.locator('.group-header').click();
  console.log('  30m group:', await sec.locator('.task-title-btn').allTextContents());
  // 4. Deadlines view: Today +
  await p.click('#views-bar >> text=Deadlines'); await p.waitForTimeout(150);
  console.log('4 deadline groups:', await p.$$eval('.group-head-row .group-header', h => h.map(x => x.textContent.replace(/\s+/g,' ').trim()).join(' | ')));
  await p.click('.group-head-row:has-text("Today") .group-add-btn'); await p.waitForTimeout(250);
  console.log('  Today + chips:', await chips()); await p.keyboard.press('Escape');
  // 5. header still collapses / expands
  const h = p.locator('.group-head-row .group-header').nth(1); const before = await p.locator('.group-section .group-body').nth(1).getAttribute('class');
  await h.click(); console.log('5 header toggles:', before, '->', await p.locator('.group-section .group-body').nth(1).getAttribute('class'));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
