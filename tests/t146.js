// Tapping the selected day again clears it; the task sheet's Dates open in the same dialog as a card's.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' })).newPage();
  await p.clock.setFixedTime(new Date('2026-12-17T10:00:00'));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; s.tasks = [{ id: 'a', title: 'Card task', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, dueDate: '2026-12-23' }]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(250);
  const D = '#dates-backdrop', day = (n) => `${D} .dp-day[data-iso="2026-12-${n}"]`, isOpen = () => p.isVisible(D + '.open'), hint = () => p.textContent(D + ' .dp-hint');
  const chip = async () => (await p.textContent('#sheet-dates-chip')).replace('📅', '').replace('✕', '').trim();
  const field = async (f) => (await p.textContent(`${D} .dp-field[data-field="${f}"] .dp-field-v`)).trim();
  const tap = async (s) => { await p.tap(s); await p.waitForTimeout(150); };
  // Task sheet
  await tap('#fab-add-task'); await p.fill('#task-title-input', 'Sound not playing');
  await tap('#sheet-dates-chip');
  ok(await isOpen() && /Dates · Sound not playing/.test(await p.textContent(D)) && !(await p.isVisible('#group-options .dp')), 'opens as a dialog, not inside the sheet');
  ok(await p.evaluate(() => { const m = document.querySelector('#dates-backdrop .modal').getBoundingClientRect(), e = document.elementFromPoint(m.left + m.width / 2, m.top + m.height / 2); return !!e.closest('#dates-backdrop') && m.left >= 0 && m.right <= innerWidth; }), 'on top of the sheet, fits the phone');
  await tap(day(23)); ok(!(await isOpen()) && /23/.test(await chip()), 'a day: set and closed: ' + await chip());
  await tap('#sheet-dates-chip'); ok(await hint() === 'Tap the due day again to clear it', 'says how to clear');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/sheet-dates-dialog.png') });
  await tap(day(23)); ok(!(await isOpen()) && await chip() === 'Dates', 'the same day again: cleared: ' + await chip());
  await tap('#sheet-dates-chip'); await tap(D + ' .dp-day.today'); ok(await chip() === 'Due Today', 'Today');
  await tap('#sheet-dates-chip'); await tap(D + ' .dp-day.today'); ok(await chip() === 'Dates', 'Today again: cleared');
  await tap('#sheet-dates-chip'); ok(!(await p.$(D + ' .dp-pick')) && !(await p.$(D + ' .dp-load')) && !(await p.$(D + ' .dp-bar')), 'no quick-pick chips; no workload without a team'); await tap(D + ' .icon-btn');
  // Start and due; the same day in both
  await tap('#sheet-dates-chip'); await tap(D + ' .dp-field[data-field="start"]'); await tap(day(21)); ok(await isOpen() && await field('start') !== '—', 'start set, stays open for the due day');
  await tap(D + ' .dp-field[data-field="start"]'); ok(await hint() === 'Tap the start day again to clear it', 'start: says how to clear');
  await tap(day(21)); ok(await isOpen() && await field('start') === '—', 'start day again: cleared');
  await tap(day(21)); await tap(day(21)); ok(!(await isOpen()) && (await chip()).split('21').length === 3, 'one-day range: ' + await chip());
  await tap('#sheet-dates-chip'); await tap(day(21)); ok(/^Start/.test(await chip()), 'clearing Due keeps Start: ' + await chip());
  // Repeat keeps the dialog open
  await tap('#sheet-dates-chip'); await tap(D + ' .repeat-day[data-day="1"]'); ok(await isOpen() && await p.locator(D + ' .repeat-day.selected').count() === 1 && /↻ Mon/.test(await chip()), 'repeat day: stays open');
  await tap(D + ' .repeat-day[data-day="1"]');
  // Escape and a tap outside close only the dialog
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(!(await isOpen()) && await p.isVisible('#task-sheet.open'), 'Escape closes only the dialog');
  await tap('#sheet-dates-chip'); await p.touchscreen.tap(195, 6); await p.waitForTimeout(150); ok(!(await isOpen()) && await p.isVisible('#task-sheet.open') && await p.inputValue('#task-title-input') === 'Sound not playing', 'a tap outside too');
  await tap('#btn-save-task'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.title === 'Sound not playing'); return t.startDate === '2026-12-21' && !t.dueDate; }), 'saved with the task');
  // A card
  const due = () => p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'a').dueDate || '');
  const card = async () => { await p.locator('#task-output [data-task-id="a"] [data-quick="due"]').first().tap(); await p.waitForTimeout(200); };
  await card(); await tap(day(23)); ok(await due() === '' && !(await isOpen()) && /cleared/.test(await p.textContent('#toast')), 'card: the same day again clears, saves and closes');
  await card(); await tap(day(24)); ok(await due() === '2026-12-24', 'card: set again');
  await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'a'); t.repeatDays = [1]; window.TreeFlowApp.render(); });
  await card(); await tap(day(24)); ok(await due() === '2026-12-21' && /next is/.test(await p.textContent('#toast')), 'card, repeating: goes to its next day: ' + await due());
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
