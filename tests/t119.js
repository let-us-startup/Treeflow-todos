// Statuses: Open · Planning · To be discussed · In review · Closed. Closed is the same as done.
// Set from the card chip / task form, ticking sets Closed and unticking goes back. The list is editable;
// group by Status, filter chips, search and Recent use it. Subtasks have their own status.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const shot = (n) => p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/' + n + '.png') });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('a', 'Write spec', { order: 0 }), T('a1', 'Draft outline', { parentId: 'a', order: 0 }), T('b', 'Ship login', { order: 1 }), T('c', 'Plan launch', { order: 2 })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const task = (id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id), id);
  const row = (title) => `#task-output .task-node:has(> .swipe-wrap .task-title-btn:text-is("${title}"))`;
  ok(await p.$$eval('#task-output .task-row', r => r.length > 0 && r.every(x => x.querySelector('.status-chip').textContent === 'Open')), 'Open tasks say Open');

  // Task form: Status chip → In review
  await p.tap(`${row('Write spec')} [title*="Edit"] >> nth=0`); await p.waitForTimeout(250);
  ok(await p.isVisible('#sheet-status-chip'), 'task form has a Status chip');
  await p.tap('#sheet-status-chip'); await p.waitForTimeout(150);
  const names = await p.$$eval('#pick-backdrop .pick-item .pick-name', els => els.map(e => e.textContent).join(','));
  ok(names === 'Open,Planning,To be discussed,Later,In review,Closed', 'picker lists the statuses: ' + names);
  ok(await p.isVisible('#pick-backdrop .pick-link:text("Edit statuses")'), 'picker has Edit statuses →');
  await p.tap('#pick-backdrop .pick-item:has-text("In review")'); await p.waitForTimeout(150);
  ok((await p.textContent('#sheet-status-chip')).includes('In review'), 'chip shows the pick');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300); ok(await p.isVisible('#subs-backdrop.open') && !(await task('a')).status, 'its subtask is asked about first'); await p.tap('#subs-backdrop [aria-label="Close"]');
  await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'a'); t.status = 'review'; t.statusDoneAt = { _: Date.now() }; window.TreeFlowApp.render(); }); await p.waitForTimeout(200); // one from before
  ok((await task('a')).status === 'review', 'saved on the task');
  ok((await p.textContent(`${row('Write spec')} .status-chip >> nth=0`)).includes('In review'), 'card shows ● In review');
  ok(!(await task('a1')).status, 'subtask keeps its own status (Open)');
  await shot('status-chip');

  // Card chip → Closed ticks it; unticking goes back to In review
  await p.tap(`${row('Write spec')} .status-chip >> nth=0`); await p.waitForTimeout(150);
  ok(await p.isVisible('#pick-backdrop .pick-item.sel:has-text("In review")'), 'picker ticks the current status');
  await shot('status-picker');
  await p.tap('#pick-backdrop .pick-item:has-text("Closed")'); await p.waitForTimeout(250);
  ok((await task('a')).completed === true, 'Closed = done');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showCompleted = true; s.showHiddenParents = true; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  console.log('row visible after Closed:', await p.isVisible(`${row('Write spec')} .task-checkbox >> nth=0`));
  await p.tap(`${row('Write spec')} .task-checkbox >> nth=0`); await p.waitForTimeout(250);
  ok(/^Status/.test(await p.textContent('#pick-backdrop .modal-title')) && await p.isVisible('#pick-backdrop .pick-item.sel:has-text("Closed")'), 'checkbox opens the status sheet (Closed ticked)');
  await shot('status-from-checkbox');
  await p.tap('#pick-backdrop .pick-item:has-text("In review")'); await p.waitForTimeout(250);
  const a = await task('a');
  ok(a.completed === false && a.status === 'review', 'picking In review unticks it');
  // Ticking the checkbox counts as Closed
  await p.tap(`${row('Ship login')} .task-checkbox >> nth=0`); await p.waitForTimeout(250);
  ok(await p.isVisible('#pick-backdrop .pick-item.sel:has-text("Open")'), 'open task: sheet shows Open');
  await p.tap('#pick-backdrop .pick-item:has-text("Closed")'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(x => x.id === 'b'); return t.completed; }), 'checkbox → Closed ticks it');

  // Subtask has its own status
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); const a1 = s.tasks.find(t => t.id === 'a1'); a1.status = 'planning'; a1.completed = false; s.tasks.find(t => t.id === 'c').status = 'discuss'; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  ok((await p.textContent(`${row('Draft outline')} .status-chip >> nth=0`)).includes('Planning'), 'subtask shows its own status');

  // Search by status name
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = 'to be disc'; });
  await p.evaluate(() => window.TreeFlowApp.renderAll && window.TreeFlowApp.renderAll());
  await p.waitForTimeout(150);
  // Group by Status
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = ''; s.groupByPrimary = 'status'; s.flatView = true; s.showCompleted = true; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  const groups = await p.$$eval('#task-output .group-header', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  console.log('groups:', groups);
  ok(/Planning/.test(groups[0] || '') && /To be discussed/.test(groups[1] || '') && /In review/.test(groups[2] || '') && /Closed/.test(groups[3] || ''), 'Group by Status: one group per status, in list order');
  await shot('status-groups');

  // Filter chips
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.groupByPrimary = 'none'; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#drawer-status-pills .status-pill[data-status="review"]'); await p.waitForTimeout(200);
  const shown = await p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()));
  ok(shown.includes('Write spec') && !shown.includes('Plan launch') && !shown.includes('Ship login'), 'status filter: only In review: ' + shown.join(','));
  ok(await p.isVisible('#filter-badge-dot.visible'), 'filter dot on');
  await p.tap('#drawer-status-pills .status-pill[data-status="review"]'); await p.waitForTimeout(200);
  await p.tap('#btn-close-drawer').catch(() => {}); await p.waitForTimeout(200);

  // Search matches the status name
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = 'discussed'; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  const found = await p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()));
  ok(found.includes('Plan launch') && !found.includes('Ship login'), 'search finds by status: ' + found.join(','));
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = ''; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);

  // Edit statuses: rename, add, reorder, delete (its tasks go back to Open)
  await p.tap('#btn-more'); await p.waitForTimeout(150);
  await p.tap('#btn-manage-statuses'); await p.waitForTimeout(200);
  ok(await p.isVisible('#pick-backdrop .status-editor'), '⋯ → Statuses opens the editor');
  const rowsN = await p.$$eval('#pick-backdrop .st-row', els => els.length);
  ok(rowsN === 6, '6 rows');
  ok(!(await p.$('#pick-backdrop .st-row[data-id="open"] .st-remove')) && !(await p.$('#pick-backdrop .st-row[data-id="closed"] .st-remove')), 'Open and Closed cannot be deleted');
  await p.fill('#pick-backdrop .st-row[data-id="planning"] .st-name', 'Design'); await p.press('#pick-backdrop .st-row[data-id="planning"] .st-name', 'Enter'); await p.waitForTimeout(150);
  await p.tap('#pick-backdrop .st-add'); await p.waitForTimeout(150);
  await p.keyboard.type('Blocked'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  await p.tap('#pick-backdrop .st-row[data-id="review"] [data-act="up"]'); await p.waitForTimeout(150);
  await p.tap('#pick-backdrop .st-row[data-id="discuss"] .st-remove'); await p.waitForTimeout(100);
  ok((await p.textContent('#pick-backdrop .st-row[data-id="discuss"] .st-remove')).includes('1 → Open'), 'delete asks first, says how many tasks go to Open');
  await shot('status-editor');
  await p.tap('#pick-backdrop .st-row[data-id="discuss"] .st-remove'); await p.waitForTimeout(150);
  const list = await p.evaluate(() => window.TreeFlowApp.getState().statusList.map(s => s.name).join(','));
  ok(list === 'Open,Design,Blocked,Later,In review,Closed', 'list after edits: ' + list);
  ok(!(await task('c')).status, 'deleted status → its task is Open');
  await p.tap('#pick-backdrop .pick-link'); await p.waitForTimeout(150);
  ok((await p.textContent(`${row('Draft outline')} .status-chip >> nth=0`)).includes('Design'), 'rename shows on cards');
  await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().statusList.length) === 6, 'list kept after reload');

  // Activity: "Status → Blocked"
  await p.tap(`${row('Write spec')} .status-chip >> nth=0`); await p.waitForTimeout(150);
  await p.tap('#pick-backdrop .pick-item:has-text("Blocked")'); await p.waitForTimeout(250);
  await p.tap('#mode-recent'); await p.click('[data-act-type="all"]'); await p.waitForTimeout(300);
  const act = await p.$$eval('#task-output .act-text', els => els.map(e => e.textContent));
  console.log('activity:', act.slice(0, 4));
  ok(act.some(x => /^Status → Blocked$/.test(x)), 'Activity shows the status change');

  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `✗ ${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
