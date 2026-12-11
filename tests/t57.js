const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  console.log('row buttons:', await p.$eval('.task-row .task-row-actions', e => [...e.children].map(b => b.title).join(' | ')), '| direction:', await p.$eval('.task-row .task-row-actions', e => getComputedStyle(e).flexDirection));
  await p.tap('.task-row:has(.task-title-btn:text-is("Creator & Team Check-ins")) .row-edit-action'); await p.waitForTimeout(250);
  console.log('pencil opens edit sheet with:', await p.inputValue('#task-title-input'), '| copy + delete in sheet:', await p.$eval('#btn-copy-title', e => !e.hidden), await p.$eval('#btn-delete-task', e => getComputedStyle(e).display !== 'none'));
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1100, height: 800 }); await p.waitForTimeout(150);
  console.log('desktop direction:', await p.$eval('.task-row .task-row-actions', e => getComputedStyle(e).flexDirection));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
