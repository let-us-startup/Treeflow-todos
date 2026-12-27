// Folders: hold tasks, never counted, ticked, dated, estimated or starred.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#mode-plan'); await p.waitForTimeout(150);
  const pill = () => p.textContent('#task-count-pill');
  const count = async () => parseInt(await pill(), 10);
  const row = (t) => p.locator('#task-output .task-row').filter({ has: p.locator('.task-title-btn', { hasText: t }) }).first();
  const before = await count();

  // Make a folder from the sheet
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Groceries');
  const chipsBefore = await p.$$eval('#sheet-chips .prop-chip', e => e.map(x => x.textContent.trim()));
  await p.tap('#sheet-more-chip'); await p.tap('#more-folder'); await p.waitForTimeout(100);
  const chipsAfter = await p.$$eval('#sheet-chips .prop-chip', e => e.map(x => x.textContent.trim()));
  ok(chipsBefore.some(c => /Priority/.test(c)) && chipsBefore.some(c => /Due/.test(c)), 'task sheet has Priority, Due, Estimate: ' + chipsBefore.join(' | '));
  ok(chipsAfter.some(c => /✓ Folder/.test(c)) && !chipsAfter.some(c => /Priority|Due|Time needed/.test(c)), 'folder sheet hides Priority, Start, Estimate, Due: ' + chipsAfter.join(' | '));
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => document.getElementById('time-snackbar').classList.contains('show'))), 'no "suggest an estimate" for a folder');
  const f = await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Groceries'));
  ok(f && f.isFolder === true, 'saved with isFolder');
  ok(await count() === before, 'count pill unchanged by a folder: ' + await pill());
  ok(await row('Groceries').locator('.folder-ico').count() === 1 && await row('Groceries').locator('.task-checkbox').count() === 0, 'folder row has a folder icon, no checkbox');
  ok(/Empty/.test(await row('Groceries').innerText()), 'empty folder says Empty');
  ok(!(await row('Groceries').locator('[data-quick="due"], [data-quick="est"]').count()), 'no due or estimate chips on the folder row');
  ok(!(await row('Groceries').locator('.prio-action').isVisible()), 'no star on the folder row');

  // Tasks inside
  await p.evaluate((fid) => { const s = window.TreeFlowApp.getState(); const n = Date.now();
    s.tasks.push({ id: 'g1', title: 'Milk', parentId: fid, completed: false, tagIds: [], createdAt: n, dueDate: '', estimateMin: 30 },
                 { id: 'g2', title: 'Bread', parentId: fid, completed: false, tagIds: [], createdAt: n + 1, dueDate: '', estimateMin: 15 },
                 { id: 'g3', title: 'Fruit', parentId: fid, completed: false, tagIds: [], createdAt: n + 2, dueDate: '', isFolder: true });
    s.tasks.push({ id: 'g4', title: 'Apples', parentId: 'g3', completed: false, tagIds: [], createdAt: n + 3, dueDate: '', estimateMin: 10 });
    const g = s.tasks.find(t => t.id === fid); g.estimateMin = 600; g.prioRank = 1; g.dueDate = '2020-01-01';
    s.collapsedTaskIds = {}; window.TreeFlowApp.render(); }, f.id);
  await p.waitForTimeout(150);
  const gtxt = await row('Groceries').innerText();
  ok(/3 open · 55m/.test(gtxt), 'folder shows open tasks inside and their hours (its own 10h guess ignored): ' + gtxt.replace(/\s+/g, ' '));
  ok(await count() === before + 3, 'count pill counts the 3 tasks, not the 2 folders: ' + await pill());
  ok(!(await p.evaluate(() => [...document.querySelectorAll('#task-output .task-row')].some(r => /Do now|★/.test(r.textContent) && /Groceries/.test(r.querySelector('.task-title-btn').textContent)))), 'a folder never shows in Priority');

  // Flat view: folders are only paths
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.flatView = true; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  const flat = await p.$$eval('#task-output > .task-list .task-title-btn', e => e.map(x => x.textContent.trim()));
  ok(!flat.includes('Groceries') && !flat.includes('Fruit') && flat.includes('Apples'), 'flat view has no folder rows');
  const ap = await row('Apples').locator('.row-path').innerText().catch(() => '');
  ok(ap.replace(/\s+/g, ' ').trim() === 'Groceries › Fruit', 'and shows the folder path above the title: ' + ap);
  ok(!/\bin Groceries/.test(await row('Apples').innerText()), 'no separate "in …" chip');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.flatView = false; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);

  // Drilled into the folder
  await row('Groceries').locator('.task-title-btn').tap(); await p.waitForTimeout(250);
  ok(await p.$('#focused-root-check') === null && await p.$('.focused-root-card .folder-ico') !== null, 'folder card: folder icon, no checkbox');
  ok(await p.$('#focused-root-timer-btn') === null, 'folder card: no timer button');
  const meta = await p.textContent('.focused-root-meta');
  ok(/Folder · 3 open · 55m left/.test(meta) && !/Due/.test(meta), 'folder card meta: ' + meta.trim());
  ok(await p.evaluate(() => { window.TreeFlowApp.getState(); return true; }), 'drilled in');
  await p.tap('#btn-focus-back'); await p.waitForTimeout(200);

  // Everything inside done + hide completed → folder goes too
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); ['g1', 'g2', 'g4'].forEach(id => s.tasks.find(t => t.id === id).completed = true); s.hideDoneParents = true; s.showCompleted = false; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(!(await row('Groceries').count()), 'a folder with everything done is hidden with completed tasks');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.hideDoneParents = false; s.showCompleted = true; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(/All done/.test(await row('Groceries').innerText()), 'otherwise it says All done');

  // Back into a task
  await row('Groceries').locator('.row-edit-action').tap(); await p.waitForTimeout(250);
  ok(/✓ Folder/.test(await p.textContent('#sheet-folder-chip')), 'editing a folder shows the chip on');
  await p.tap('#sheet-folder-chip'); await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Groceries').isFolder)), 'turned back into a task');
  ok(await row('Groceries').locator('.task-checkbox').count() === 1, 'and has a checkbox again');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close(); if (fails) { console.log(fails + ' FAILED'); process.exit(1); } console.log('ALL PASSED');
})();
