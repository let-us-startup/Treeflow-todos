// Sheet drafts: closing the sheet by accident keeps what you typed; Add Task brings it back with
// "Draft restored · Discard". Works across a reload, for subtask rows, and for edits. Saving clears it.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks = [{ id: 'x', title: 'Existing', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, description: 'old notes' }]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(250);
  const n = () => p.evaluate(() => window.TreeFlowApp.getState().tasks.length);
  const noteOn = () => p.isVisible('#draft-note');
  const tapOutside = async () => { await p.mouse.click(190, 60); await p.waitForTimeout(250); };
  // Open and close with nothing typed: no draft
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await tapOutside();
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(!(await noteOn()), 'nothing typed: no draft');
  // Type, set an estimate, add a subtask with details, then tap outside by mistake
  await p.fill('#task-title-input', 'Plan the offsite');
  await p.fill('#task-desc-input', 'Venue + agenda');
  await p.locator('#sheet-chips .prop-chip', { hasText: 'Estimate' }).tap(); await p.locator('#group-options .tag-pill', { hasText: /^2h$/ }).tap();
  await p.tap('#btn-add-subrow'); await p.fill('#sub-list .sub-row >> nth=0 >> .sub-input', 'Book venue');
  await p.tap('#sub-list .sub-row >> nth=0 >> [data-act="more"]'); await p.waitForTimeout(150);
  await p.locator('#sheet-chips .prop-chip', { hasText: 'Estimate' }).tap(); await p.locator('#group-options .tag-pill', { hasText: /^30m$/ }).tap();
  await tapOutside(); // from inside the subtask's sheet
  ok(!(await p.isVisible('#task-sheet.open')), 'sheet closed');
  ok(await n() === 1, 'nothing was created');
  // Reload, then Add Task brings it back
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(300);
  ok(await noteOn(), '"Draft restored" note shows');
  ok(await p.inputValue('#task-title-input') === 'Plan the offsite' && await p.inputValue('#task-desc-input') === 'Venue + agenda', 'title and notes back (after a reload)');
  ok(/2h/.test(await p.textContent('#sheet-chips')), 'estimate back');
  ok(await p.inputValue('#sub-list .sub-row >> nth=0 >> .sub-input') === 'Book venue' && /30m/.test(await p.textContent('#sub-list .sub-row >> nth=0 >> .sub-meta')), 'subtask row and its details back');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/draft-restored.png') });
  // Discard gives a clean sheet
  await p.tap('#btn-draft-discard'); await p.waitForTimeout(300);
  ok(await p.inputValue('#task-title-input') === '' && !(await noteOn()) && (await p.$$('#sub-list .sub-row')).length === 0, 'Discard: clean sheet');
  await tapOutside();
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(!(await noteOn()) && await p.inputValue('#task-title-input') === '', 'discarded draft stays gone');
  // Saving clears the draft
  await p.fill('#task-title-input', 'Saved one');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await p.inputValue('#task-title-input') === 'Saved one', 'Esc also keeps a draft');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  await p.evaluate(() => document.getElementById('time-snackbar').classList.remove('show'));
  ok(await n() === 2, 'saved');
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(!(await noteOn()) && await p.inputValue('#task-title-input') === '', 'after saving: no draft');
  await tapOutside();
  // Edits: unsaved changes come back for that task only
  await p.tap('.task-row:has(.task-title-btn:text-is("Existing")) .row-edit-action'); await p.waitForTimeout(300);
  ok(!(await noteOn()), 'edit: no draft at first');
  await p.fill('#task-desc-input', 'new notes');
  await tapOutside();
  ok((await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'x').description)) === 'old notes', 'edit not saved by closing');
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(!(await noteOn()), 'a new task does not get the edit draft');
  await tapOutside();
  await p.tap('.task-row:has(.task-title-btn:text-is("Existing")) .row-edit-action'); await p.waitForTimeout(300);
  ok(await noteOn() && await p.inputValue('#task-desc-input') === 'new notes', 'edit draft back on that task');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'x').description)) === 'new notes', 'edit saved');
  await p.tap('.task-row:has(.task-title-btn:text-is("Existing")) .row-edit-action'); await p.waitForTimeout(300);
  ok(!(await noteOn()), 'after saving the edit: no draft');
  // Opening and closing an edit without changes leaves no draft
  await tapOutside();
  await p.tap('.task-row:has(.task-title-btn:text-is("Existing")) .row-edit-action'); await p.waitForTimeout(300);
  ok(!(await noteOn()), 'unchanged edit: no draft');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
