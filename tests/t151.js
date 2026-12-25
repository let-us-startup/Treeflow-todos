// The task name box: one line, growing to three, then it scrolls. Enter still saves; a name never holds a line break.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 852 }, colorScheme: 'dark' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  const long = 'Points animation should repeat every time I open the tasks page on my phone';
  await p.evaluate((long) => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; s.tasks = [{ id: 'a', title: long, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }, long);
  await p.reload(); await p.waitForTimeout(300);
  const T = '#task-title-input';
  const lines = () => p.$eval(T, e => Math.round((e.getBoundingClientRect().height - 12) / 25));
  const val = () => p.inputValue(T);
  const open = async () => { await p.evaluate(() => document.getElementById('fab-add-task').click()); await p.waitForTimeout(350); };
  await open();
  ok(await lines() === 1, 'empty: 1 line');
  await p.fill(T, 'Buy milk'); ok(await lines() === 1, 'short: 1 line');
  await p.fill(T, 'Points animation should repeat every time'); ok(await lines() === 2, 'longer: 2 lines');
  await p.fill(T, long); ok(await lines() === 3 && await p.$eval(T, e => e.scrollHeight <= e.clientHeight), 'long: 3 lines, all of it visible');
  const top = await p.evaluate(() => ['btn-clear-title', 'btn-copy-title', 'task-title-input'].map(i => document.getElementById(i).getBoundingClientRect().top));
  ok(Math.abs(top[0] - top[2]) < 2 && Math.abs(top[1] - top[2]) < 2, '✕ and copy level with the first line');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/title-3-lines.png') });
  await p.fill(T, long + ' ' + long); ok(await lines() === 3 && await p.$eval(T, e => { e.scrollTop = 999; return e.scrollTop > 0; }), 'longer still: 3 lines, scrolls');
  await p.tap('#btn-clear-title'); ok(await lines() === 1 && await val() === '', '✕: back to 1 line');
  await p.tap('#name-trim-undo'); ok(await lines() === 3, 'Undo: 3 again');
  await p.fill(T, ''); await p.focus(T); await p.evaluate(() => document.execCommand('insertText', false, 'Call Sam\n  about\r\nthe lease')); ok(await val() === 'Call Sam about the lease', 'pasted line breaks become spaces: ' + JSON.stringify(await val()));
  ok(await p.$eval(T, e => e.selectionStart === e.value.length), 'the cursor stays at the end');
  await p.press(T, 'Enter'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Call Sam about the lease')), 'Enter saves');
  if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(250); }
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; window.TreeFlowApp.render(); document.getElementById('mode-plan').click(); }); await p.waitForTimeout(250);
  await p.evaluate(() => document.querySelector('.task-row[data-task-id="a"] [title="Edit task"]').click()); await p.waitForTimeout(350);
  ok(await val() === long && await lines() === 3, 'editing: opens at 3 lines');
  await p.setViewportSize({ width: 852, height: 393 }); await p.waitForTimeout(150); const wide = await lines(); await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(150);
  ok(wide < 3 && await lines() === 3, 'turning the phone: fits again (' + wide + ' line wide)');
  // A subtask's details use the same box
  await p.evaluate(() => { document.getElementById('task-sheet-backdrop').click(); }); await p.waitForTimeout(300); await open(); await p.fill(T, 'Main'); await p.tap('#btn-add-subrow'); await p.fill('.sub-input', long); await p.waitForTimeout(100);
  await p.evaluate(() => document.querySelector('#sub-list .sub-more').click()); await p.waitForTimeout(350);
  ok(await val() === long && await lines() === 3, "a subtask's details: 3 lines"); await p.tap('#btn-save-task'); await p.waitForTimeout(350); ok(await val() === 'Main' && await lines() === 1, 'back on the main task: 1 line');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
