// Row due chip: the finger lands on a real date input (no picker opened from code), and the date saves
// on change or, if the phone only fires blur, on blur. Also in the Priority lane.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#mode-execute'); await p.waitForTimeout(250);
  const chip = p.locator('#task-output .task-row.prio-top [data-quick="due"]').first();
  ok(await chip.count() === 1, 'Do-now row in the Priority lane has a due chip');
  const bx = await chip.boundingBox();
  const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.matches('input[type=date].quick-date-input'); }, [bx.x + bx.width / 2, bx.y + bx.height / 2]);
  ok(hit, 'a tap on the chip lands on the date input itself');
  const title = await p.locator('#task-output .task-row.prio-top .task-title-btn').first().textContent();
  const due = () => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t).dueDate, title);
  // change event
  await chip.locator('input').evaluate((i) => { i.focus(); i.value = '2026-12-24'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.waitForTimeout(200);
  ok(await due() === '2026-12-24', 'change saves: ' + await due());
  ok((await p.textContent('#toast')).includes('Due Dec 24'), 'toast confirms');
  // only input + blur (no change event)
  const chip2 = p.locator('#task-output .task-row.prio-top [data-quick="due"]').first();
  await chip2.locator('input').evaluate((i) => { i.focus(); i.value = '2026-12-28'; i.dispatchEvent(new Event('input', { bubbles: true })); i.blur(); });
  await p.waitForTimeout(200);
  ok(await due() === '2026-12-28', 'blur alone also saves: ' + await due());
  ok((await p.locator('#task-output .task-row.prio-top [data-quick="due"]').first().textContent()).includes('Dec 28'), 'chip shows the new date');
  // tapping the chip doesn't open the task
  await p.locator('#task-output .task-row.prio-top [data-quick="due"]').first().tap(); await p.waitForTimeout(200);
  ok(!(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId)), 'tapping the chip doesn\'t open the task');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
