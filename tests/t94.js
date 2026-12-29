// Card Due chip opens the same calendar as the sheet: one tap on a day saves the due date and closes;
// Start → day keeps it open for the due day. Works in the Priority lane too.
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
  const chip = () => p.locator('#task-output .task-row.prio-top [data-quick="due"]').first();
  await chip().tap(); await p.waitForTimeout(200);
  ok(await p.isVisible('#dates-backdrop.open .dp-grid'), 'Due chip opens the calendar');
  ok(!(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId)), 'and doesn\'t open the task');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/card-dates.png') });
  await p.tap('#dates-backdrop .dp-day[data-iso="2026-12-24"]'); await p.waitForTimeout(250);
  ok((await get()).dueDate === '2026-12-24', 'one tap saves the due date');
  ok(!(await p.isVisible('#dates-backdrop.open')), 'and closes');
  ok((await chip().textContent()).includes('Dec 24'), 'chip shows Dec 24');
  // range
  await chip().tap(); await p.waitForTimeout(200);
  await p.tap('#dates-backdrop .dp-field[data-field="start"]');
  await p.tap('#dates-backdrop .dp-day[data-iso="2026-12-21"]'); await p.waitForTimeout(150);
  ok(await p.isVisible('#dates-backdrop.open'), 'after the start it stays open');
  ok((await get()).startDate === '2026-12-21', 'start saved');
  await p.tap('#dates-backdrop .dp-day[data-iso="2026-12-28"]'); await p.waitForTimeout(250);
  let t = await get();
  ok(t.startDate === '2026-12-21' && t.dueDate === '2026-12-28' && !(await p.isVisible('#dates-backdrop.open')), 'range saved and closed: ' + t.startDate + ' → ' + t.dueDate);
  ok((await p.textContent('#toast')).includes('→'), 'toast shows the range');
  // clear due
  // (it starts later now, so it waits under Coming up)
  await p.tap('.prio-coming'); await p.waitForTimeout(200); await p.locator('.prio-coming-list [data-quick="due"]').first().tap(); await p.waitForTimeout(200);
  await p.tap('#dates-backdrop .dp-day.due'); await p.waitForTimeout(200);
  ok(!(await get()).dueDate, 'the due day again clears it');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
