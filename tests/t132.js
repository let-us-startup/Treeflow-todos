// Rename a sub view from the top of the Filters dialog. Only the name changes; built-in views have no Rename.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    s.views.push({ ...s.views.find(v => v.id === 'view-timeline'), id: 'v1', name: 'Flat', builtin: false, groupByPrimary: 'none', flatView: true });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(250);
  const chips = () => p.$$eval('#views-bar .view-chip', e => e.map(x => x.textContent.trim()).join('|'));
  const view = () => p.evaluate(() => window.TreeFlowApp.getState().views.find(v => v.id === 'v1'));
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  await p.locator('#views-bar .view-chip', { hasText: 'Timeline' }).tap(); await p.waitForTimeout(150);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#btn-view-rename')), 'built-in view: no Rename');
  await p.tap('#btn-x-drawer'); await p.waitForTimeout(150);
  await p.tap('#views-bar .view-chip[data-view-id="v1"]'); await p.waitForTimeout(150);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(await p.textContent('#view-name-text') === 'Flat' && await p.isVisible('#btn-view-rename'), 'own view: name and Rename at the top');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/view-name.png') });
  await p.selectOption('#group-by-primary', 'status'); await p.waitForTimeout(150); // an unsaved change
  await p.tap('#btn-view-rename'); await p.waitForTimeout(150);
  ok(await p.inputValue('#view-name-input') === 'Flat' && await p.evaluate(() => document.activeElement.id) === 'view-name-input', 'field opens with the name, focused');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/view-rename.png') });
  await p.fill('#view-name-input', 'timeline'); await p.tap('#btn-view-rename-save'); await p.waitForTimeout(100);
  ok(/already a view/.test(await p.textContent('#view-name-error')) && (await view()).name === 'Flat', 'a name in use is refused');
  await p.fill('#view-name-input', '  '); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok(/Give the view a name/.test(await p.textContent('#view-name-error')), 'empty is refused');
  await p.fill('#view-name-input', 'Nope'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(await p.isVisible('#filter-drawer') && await p.textContent('#view-name-text') === 'Flat', 'Esc cancels the rename, dialog stays');
  await p.tap('#btn-view-rename'); await p.fill('#view-name-input', 'My <b>list</b>'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  const v = await view();
  ok(v.name === 'My <b>list</b>' && /My <b>list<\/b>/.test(await chips()) && !/Flat/.test(await chips()), 'renamed on the chip: ' + await chips());
  ok(v.groupByPrimary === 'none' && await p.isEnabled('#btn-drawer-update-view') && await p.inputValue('#group-by-primary') === 'status', 'unsaved filter change stays, still unsaved');
  await p.tap('#btn-view-rename'); await p.fill('#view-name-input', 'My <B>list</B>'); await p.tap('#btn-view-rename-save'); await p.waitForTimeout(150);
  ok((await view()).name === 'My <B>list</B>', 'same name in other capitals is fine');
  await p.tap('#btn-view-rename'); await p.tap('#btn-x-drawer'); await p.waitForTimeout(150); await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(150);
  ok(!(await p.isVisible('#view-name-input')), 'closing the dialog drops an unfinished rename');
  await p.reload(); await p.waitForTimeout(250);
  ok(/My <B>list/.test(await chips()), 'kept after a reload');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
