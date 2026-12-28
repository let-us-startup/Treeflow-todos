// Place picker in the task sheet: + makes a new task inside the selected place and puts the new task there;
// typing a name that doesn't exist offers "Create …". What was typed in the sheet stays.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('f', 'Treeflow features'), T('m', 'Mobile App')];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const get = (title) => p.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), title);
  const where = () => p.textContent('#loc-trigger-text').then(t => t.replace(/^.*›/, '').trim());
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Add invoice PDF');
  await p.fill('#task-desc-input', 'From the billing page');
  // pick Treeflow features, then + → new task inside it
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.tap('#loc-dd-list .loc-opt-name:text-is("Treeflow features")'); await p.waitForTimeout(150);
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  ok(await p.isVisible('#loc-dd-add'), '+ next to the search');
  await p.tap('#loc-dd-add'); await p.waitForTimeout(150);
  ok((await p.getAttribute('#loc-dd-search', 'placeholder')).includes('New task in Treeflow features'), 'search turns into a name box: ' + await p.getAttribute('#loc-dd-search', 'placeholder'));
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/loc-add.png') });
  await p.fill('#loc-dd-search', 'Billing');
  ok((await p.textContent('#loc-dd-list')).includes('Create “Billing” in Treeflow features'), 'shows what will be made');
  await p.press('#loc-dd-search', 'Enter'); await p.waitForTimeout(250);
  const billing = await get('Billing');
  ok(billing && billing.parentId === 'f', 'Billing made inside Treeflow features');
  ok(await where() === 'Billing' && !(await p.isVisible('#loc-dropdown')), 'it becomes the place, picker closes: ' + await where());
  ok(await p.inputValue('#task-title-input') === 'Add invoice PDF' && await p.inputValue('#task-desc-input') === 'From the billing page', 'title and description kept');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  ok((await get('Add invoice PDF')).parentId === billing.id, 'task saved inside Billing');
  await p.evaluate(() => { const e = document.getElementById('time-snackbar'); e && e.classList.remove('show'); });
  // shortcut: search finds nothing → Create row
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.tap('#loc-dd-list .loc-opt-name:text-is("Mobile App")'); await p.waitForTimeout(150);
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.fill('#loc-dd-search', 'Mobile');
  const rowsM = await p.$$eval('#loc-dd-list .loc-opt', e => e.map(x => x.textContent.trim()));
  ok(rowsM[0].includes('Mobile App') && rowsM[rowsM.length - 1].includes('Create “Mobile”'), 'partial match: matches first, Create last: ' + rowsM.join(' | '));
  await p.fill('#loc-dd-search', 'Release 2.1');
  const crow = await p.textContent('#loc-dd-list .loc-opt.create');
  ok(crow.includes('Create “Release 2.1” in Mobile App'), 'no match → Create row: ' + crow);
  await p.tap('#loc-dd-list .loc-opt.create .loc-opt-name'); await p.waitForTimeout(250);
  const rel = await get('Release 2.1');
  ok(rel && rel.parentId === 'm' && await where() === 'Release 2.1', 'made in Mobile App and picked');
  // exact name → no Create row
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.fill('#loc-dd-search', 'billing');
  ok(!(await p.$('#loc-dd-list .loc-opt.create')), 'exact existing name → no Create row');
  // + with empty name does nothing
  await p.fill('#loc-dd-search', '');
  await p.tap('#loc-dd-add'); await p.waitForTimeout(100);
  const n0 = await p.evaluate(() => window.TreeFlowApp.getState().tasks.length);
  await p.press('#loc-dd-search', 'Enter'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.length) === n0, 'empty name makes nothing');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
