// Subtask details in the task sheet: ⋯ on a subtask row opens the same sheet for that subtask (dates, estimate,
// priority, notes…); Done/Back returns to the parent's sheet; everything is created together on Create/Save.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks = []; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(250);
  const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const get = (t) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), t);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Website');
  await p.fill('#task-desc-input', 'Parent notes');
  await p.tap('#btn-add-subrow'); await p.waitForTimeout(100);
  await p.fill('#sub-list .sub-row >> nth=0 >> .sub-input', 'Design');
  // Open the subtask's details
  await p.tap('#sub-list .sub-row >> nth=0 >> [data-act="more"]'); await p.waitForTimeout(200);
  ok(await p.isVisible('#sub-draft-bar') && /Website/.test(await p.textContent('#sub-draft-bar')), 'bar: subtask of Website');
  ok(await p.inputValue('#task-title-input') === 'Design', 'title is the subtask name');
  ok(await p.isHidden('#sheet-subtasks') && await p.isHidden('.sheet-in-row'), 'no subtask list / In picker in the subtask sheet');
  ok((await p.textContent('#btn-save-task')).trim() === 'Done', 'button says Done');
  await p.fill('#task-desc-input', 'Use the new logo');
  await p.locator('#sheet-chips .prop-chip', { hasText: 'Estimate' }).tap(); await p.waitForTimeout(100);
  await p.locator('#group-options .tag-pill', { hasText: /^1h$/ }).tap(); await p.waitForTimeout(100);
  await p.tap('#sheet-dates-chip'); await p.waitForTimeout(100);
  await p.locator('#dates-backdrop .dp-pick', { hasText: 'Today' }).tap(); await p.waitForTimeout(100);
  await p.locator('#sheet-chips .prop-chip', { hasText: 'Priority' }).tap(); await p.waitForTimeout(100);
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/sub-details.png') });
  await p.tap('#btn-save-task'); await p.waitForTimeout(250);
  // Back on the parent
  ok(await p.inputValue('#task-title-input') === 'Website' && await p.inputValue('#task-desc-input') === 'Parent notes', 'parent title and notes kept');
  ok(await p.isHidden('#sub-draft-bar') && await p.isVisible('#sheet-subtasks'), 'back on the parent sheet');
  const meta = await p.textContent('#sub-list .sub-row >> nth=0 >> .sub-meta');
  ok(/📅/.test(meta) && /1h/.test(meta) && /★/.test(meta) && /📝/.test(meta), 'row shows a summary: ' + meta);
  ok((await p.textContent('#btn-save-task')).trim() === 'Create Task', 'button back to Create Task');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/sub-details-row.png') });
  // A plain second row, and Back keeps changes too
  await p.tap('#btn-add-subrow'); await p.waitForTimeout(100);
  await p.fill('#sub-list .sub-row >> nth=1 >> .sub-input', 'Copy');
  await p.tap('#sub-list .sub-row >> nth=1 >> [data-act="more"]'); await p.waitForTimeout(150);
  await p.locator('#sheet-chips .prop-chip', { hasText: 'Estimate' }).tap(); await p.waitForTimeout(100);
  await p.locator('#group-options .tag-pill', { hasText: /^30m$/ }).tap(); await p.waitForTimeout(100);
  await p.tap('#btn-sub-back'); await p.waitForTimeout(200);
  ok(/30m/.test(await p.textContent('#sub-list .sub-row >> nth=1 >> .sub-meta')), 'Back keeps what you set');
  await p.tap('#btn-add-subrow'); await p.waitForTimeout(100);
  await p.fill('#sub-list .sub-row >> nth=2 >> .sub-input', 'Plain one');
  await p.tap('#btn-save-task'); await p.waitForTimeout(400);
  const w = await get('Website'), d = await get('Design'), c = await get('Copy'), pl = await get('Plain one');
  ok(w && w.description === 'Parent notes' && !w.estimateMin, 'parent created as before');
  ok(d && d.parentId === w.id && d.estimateMin === 60 && d.dueDate === today && d.description === 'Use the new logo', 'Design created with its details');
  ok(await p.evaluate((id) => !!window.TreeFlowApp.getState().tasks.find(t => t.id === id).prioRank, d.id), 'Design is a priority');
  ok(c && c.estimateMin === 30, 'Copy created with 30m');
  ok(pl && !pl.estimateMin && !pl.dueDate && pl.parentId === w.id, 'plain row created plain');
  // Closing the whole sheet from a subtask's sheet creates nothing
  const n0 = await p.evaluate(() => window.TreeFlowApp.getState().tasks.length);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Throwaway');
  await p.tap('#btn-add-subrow'); await p.fill('#sub-list .sub-row >> nth=0 >> .sub-input', 'X');
  await p.tap('#sub-list .sub-row >> nth=0 >> [data-act="more"]'); await p.waitForTimeout(150);
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.length) === n0, 'closing the sheet creates nothing');
  // Next new task: the draft comes back on the parent's sheet (not stuck in subtask mode); Discard starts clean
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await p.isVisible('#draft-note') && await p.isHidden('#sub-draft-bar') && await p.inputValue('#task-title-input') === 'Throwaway', 'draft back on the parent sheet');
  await p.tap('#btn-draft-discard'); await p.waitForTimeout(300);
  ok(await p.isHidden('#sub-draft-bar') && (await p.textContent('#btn-save-task')).trim() === 'Create Task' && await p.inputValue('#task-title-input') === '', 'next sheet starts clean');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  // Edit sheet: new subtask rows get details too
  await p.tap('.task-row:has(.task-title-btn:text-is("Website")) .row-edit-action'); await p.waitForTimeout(300);
  await p.tap('#btn-add-subrow'); await p.fill('#sub-list .sub-row >> nth=0 >> .sub-input', 'QA');
  await p.tap('#sub-list .sub-row >> nth=0 >> [data-act="more"]'); await p.waitForTimeout(150);
  await p.locator('#sheet-chips .prop-chip', { hasText: 'Estimate' }).tap(); await p.waitForTimeout(100);
  await p.locator('#group-options .tag-pill', { hasText: /^2h$/ }).tap(); await p.waitForTimeout(100);
  await p.tap('#btn-save-task'); await p.waitForTimeout(200);
  ok((await p.textContent('#btn-save-task')).trim() === 'Save', 'edit sheet: button back to Save');
  await p.tap('#btn-save-task'); await p.waitForTimeout(400);
  const qa = await get('QA');
  ok(qa && qa.parentId === w.id && qa.estimateMin === 120, 'edit: QA added under Website with 2h');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
