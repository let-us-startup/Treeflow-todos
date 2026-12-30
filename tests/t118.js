// Place picker: opening a task shows + beside it (adds at the top) and "Add here" after its subtasks (adds at
// the bottom). The new one is picked as the place and the picker closes; the sheet keeps what was typed.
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
    s.tasks = [T('f', 'Treeflow features', { order: 0 }), T('a', 'Bulk edit', { parentId: 'f', order: 0 }), T('b', 'Dark mode', { parentId: 'f', order: 1 }), T('m', 'Mobile App', { order: 1 })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const kids = () => p.evaluate(() => { const s = window.TreeFlowApp.getState(); const k = (t) => typeof t.order === 'number' ? t.order : t.createdAt; return s.tasks.filter(t => t.parentId === 'f').sort((x, y) => k(x) - k(y)).map(t => t.title).join(','); });
  const rows = () => p.$$eval('#loc-dd-list .loc-opt', els => els.map(e => (e.querySelector('input') ? '[input]' : e.textContent.trim())).join(' | '));
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'My new task');
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  ok(!(await p.$('#loc-dd-list .loc-row-add')), 'no + while closed');
  await p.tap('#loc-dd-list .loc-opt:has(.loc-opt-name:text-is("Treeflow features")) .loc-twisty'); await p.waitForTimeout(150);
  ok(await p.isVisible('#loc-dd-list .loc-opt:has(.loc-opt-name:text-is("Treeflow features")) .loc-row-add'), '+ beside the opened task');
  ok(await p.isVisible('#loc-dd-list .loc-opt.add-row'), '"Add here" after its subtasks');
  console.log('rows:', await rows());
  // top +
  await p.tap('#loc-dd-list .loc-row-add'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => document.activeElement.classList.contains('loc-add-input')), 'name box opens, focused');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/loc-add-inline.png') });
  // Add button with an empty name does nothing; Escape closes the box, not the picker
  await p.tap('#loc-dd-list .loc-add-go'); await p.waitForTimeout(150);
  ok(await kids() === 'Bulk edit,Dark mode' && await p.isVisible('#loc-dropdown.open'), 'empty name adds nothing');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(await p.isVisible('#loc-dropdown.open') && !(await p.$('#loc-dd-list .loc-add-input')), 'Esc closes the name box only');
  const picked = async (name, how) => ok(!(await p.isVisible('#loc-dropdown.open')) && (await p.textContent('#loc-trigger-text')) === 'Treeflow features›' + name && await p.inputValue('#task-title-input') === 'My new task', `${how}: picked, list closed, title kept: ` + await p.textContent('#loc-trigger-text'));
  await p.tap('#loc-dd-list .loc-row-add'); await p.waitForTimeout(150); await p.keyboard.type('Zeta'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await kids() === 'Zeta,Bulk edit,Dark mode', 'top: added at the top: ' + await kids()); await picked('Zeta', '+ and Enter');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/loc-add-picked.png') });
  // bottom
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  ok(/Bulk edit \| Dark mode \| Zeta✓ \| \+Add here/.test(await rows()), 'ticked in the list: ' + await rows());
  await p.tap('#loc-dd-list .loc-opt.add-row .loc-opt-name'); await p.waitForTimeout(150);
  await p.keyboard.type('Omega'); await p.tap('#loc-dd-list .loc-add-go'); await p.waitForTimeout(200);
  ok(await kids() === 'Zeta,Bulk edit,Dark mode,Omega', 'bottom: added at the end: ' + await kids()); await picked('Omega', 'Add here and Add');
  // the + beside the search does the same
  await p.tap('#loc-trigger'); await p.waitForTimeout(150); await p.tap('#loc-dd-add'); await p.fill('#loc-dd-search', 'Sigma'); await p.tap('#loc-dd-add'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#loc-dropdown.open')) && /Omega›Sigma$/.test(await p.textContent('#loc-trigger-text')), '+ beside the search: picked too: ' + await p.textContent('#loc-trigger-text'));
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => { const s = window.TreeFlowApp.getState(), t = s.tasks.find(t => t.title === 'My new task'); return s.tasks.find(x => x.id === t.parentId).title === 'Sigma'; }), 'the task is created there');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; window.TreeFlowApp.render(); }); await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  // collapsing hides the + rows
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.tap('#loc-dd-list .loc-opt:has(.loc-opt-name:text-is("Treeflow features")) .loc-twisty'); await p.waitForTimeout(150);
  ok(!(await p.$('#loc-dd-list .loc-row-add')) && !(await p.$('#loc-dd-list .add-row')), 'collapsed: no + rows');
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
