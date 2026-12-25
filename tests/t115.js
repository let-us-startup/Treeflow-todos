// Dates window has a Repeat section: tapping days saves at once, keeps the window open, and a later day tap doesn't close it.
const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  await p.clock.setFixedTime(new Date('2026-12-17T10:00:00'));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#mode-execute'); await p.waitForTimeout(250);
  const title = (await p.locator('#task-output .task-row.prio-top .task-title-btn').first().textContent()).trim();
  const get = () => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
  await p.locator('#task-output .task-row.prio-top [data-quick="due"]').first().tap(); await p.waitForTimeout(200);
  ok(await p.isVisible('#dates-backdrop.open .dm-repeat'), 'Repeat section under the calendar');
  ok((await p.textContent('#dates-backdrop .dm-repeat-now')).trim() === 'Off', 'shows Off');
  await p.tap('#dates-backdrop .dm-repeat .tag-pill:has-text("Weekdays")'); await p.waitForTimeout(250);
  let t = await get();
  ok(JSON.stringify(t.repeatDays) === '[1,2,3,4,5]' && !!t.dueDate, 'Weekdays saved with a due date ' + JSON.stringify([t.repeatDays, t.dueDate]));
  ok(await p.isVisible('#dates-backdrop.open'), 'window stays open');
  await p.tap('#dates-backdrop .dp-day[data-iso="2026-12-24"]'); await p.waitForTimeout(250);
  ok((await get()).dueDate === '2026-12-24' && await p.isVisible('#dates-backdrop.open'), 'picking a day after Repeat keeps it open');
  await p.tap('#dates-backdrop .dm-repeat .dp-clear'); await p.waitForTimeout(250);
  ok(!(await get()).repeatDays, "Don't repeat clears it");
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
