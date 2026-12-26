// Place picker: opening a task shows + beside it (adds at the top) and "Add here" after its subtasks (adds at
// the bottom). The picker stays open, the name box stays ready, and the sheet keeps what was typed.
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
  await p.keyboard.type('Zeta'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  await p.keyboard.type('Eta'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await kids() === 'Zeta,Eta,Bulk edit,Dark mode', 'top: added at the top, a typed list keeps its order: ' + await kids());
  ok(await p.isVisible('#loc-dropdown.open') && await p.evaluate(() => document.activeElement.classList.contains('loc-add-input')), 'picker stays open, box ready');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/loc-add-inline.png') });
  // bottom
  await p.tap('#loc-dd-list .loc-opt.add-row .loc-opt-name'); await p.waitForTimeout(150);
  await p.keyboard.type('Omega'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await kids() === 'Zeta,Eta,Bulk edit,Dark mode,Omega', 'bottom: added at the end: ' + await kids());
  ok(/Bulk edit \| Dark mode \| Eta \| Omega \| Zeta \| \[input\]/.test(await rows()), 'listed by name, box at the end: ' + await rows());
  // Add button works too; empty name does nothing
  await p.tap('#loc-dd-list .loc-add-go'); await p.waitForTimeout(150);
  ok((await kids()).split(',').length === 5, 'empty name adds nothing');
  // Escape closes the box, not the picker; picking still works and the sheet kept its title
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(await p.isVisible('#loc-dropdown.open') && !(await p.$('#loc-dd-list .loc-add-input')), 'Esc closes the name box only');
  await p.tap('#loc-dd-list .loc-opt-name:text-is("Omega")'); await p.waitForTimeout(150);
  ok((await p.textContent('#loc-trigger-text')).includes('Omega') && await p.inputValue('#task-title-input') === 'My new task', 'pick a new one as the place; title kept');
  // collapsing hides the + rows
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.tap('#loc-dd-list .loc-opt:has(.loc-opt-name:text-is("Treeflow features")) .loc-twisty'); await p.waitForTimeout(150);
  ok(!(await p.$('#loc-dd-list .loc-row-add')) && !(await p.$('#loc-dd-list .add-row')), 'collapsed: no + rows');
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
