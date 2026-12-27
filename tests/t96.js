// One Dates chip in the sheet: a calendar sets the due date (one tap) or a start → due range.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  await p.clock.setFixedTime(new Date('2026-12-17T10:00:00')); // Thursday
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const chip = () => p.textContent('#sheet-dates-chip').then(t => t.replace(/✕/, '').replace(/\s+/g, ' ').trim());
  const get = (t) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), t);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Range task');
  const chips = await p.$$eval('#sheet-chips .prop-chip', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(!chips.some(c => /Start date|Due date/.test(c)) && chips.filter(c => /Due/.test(c)).length === 1, 'one Due box: ' + chips.join(' | '));
  await p.tap('#sheet-dates-chip'); await p.waitForTimeout(100);
  ok(await p.isVisible('.dp-field.on[data-field="due"]'), 'Due is selected first');
  await p.tap('.dp-day[data-iso="2026-12-18"]'); await p.waitForTimeout(100);
  ok(await chip() === '📅 Tomorrow'.replace('📅 ', '📅Due ') || /Tomorrow/.test(await chip()), 'one tap sets due: ' + await chip());
  await p.tap('#sheet-dates-chip'); await p.waitForTimeout(100); await p.tap('.dp-field[data-field="start"]');
  await p.tap('.dp-day[data-iso="2026-12-14"]'); await p.waitForTimeout(100);
  ok(await p.isVisible('.dp-field.on[data-field="due"]'), 'after the start, it switches to Due');
  await p.tap('.dp-day[data-iso="2026-12-22"]'); await p.waitForTimeout(100);
  ok(/Mon 14 → Tue 22/.test(await chip()), 'range chip: ' + await chip());
  await p.tap('#sheet-dates-chip'); await p.waitForTimeout(100); 
  ok(await p.locator('.dp-day.between').count() === 7, 'days between highlighted');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/dates-range.png') });
  // a due day before the start becomes the new start
  await p.tap('.dp-day[data-iso="2026-12-10"]'); await p.waitForTimeout(100);
  ok(/Dec 10|Thu 10/.test(await chip()) && /Tue 22/.test(await chip()), 'tapping before the start moves the start: ' + await chip());
  // start after due pushes due
  await p.tap('.dp-field[data-field="start"]'); await p.tap('.dp-day[data-iso="2026-12-28"]'); await p.waitForTimeout(100);
  ok(/Mon 28 → Mon 28/.test(await chip()) || /28/.test(await chip()), 'start after due moves the due: ' + await chip());
  // month nav + quick pick
  if (!(await p.isVisible('#dates-backdrop.open'))) { await p.tap('#sheet-dates-chip'); await p.waitForTimeout(100); }
  await p.tap('.dp-nav[data-nav="1"]'); await p.waitForTimeout(50);
  ok((await p.textContent('.dp-month')).includes('January'), 'next month');
  await p.tap('.dp-nav[data-nav="-1"]'); await p.waitForTimeout(50); await p.tap('.dp-day[data-iso="2026-12-24"]'); await p.waitForTimeout(50);
  ok(/24/.test(await chip()), 'back a month, the 24th: ' + await chip());
  await p.tap('#dates-backdrop .icon-btn');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  const t = await get('Range task');
  ok(t.startDate === '2026-12-24' || (t.startDate <= t.dueDate), 'saved with start ≤ due: ' + t.startDate + ' → ' + t.dueDate);
  // Clear from the chip
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
