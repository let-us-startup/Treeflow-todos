// Picking a location takes its name out of the start or end of the task name: purple suggestion and location sheet.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 });
    s.tasks = [T('a', 'App dev', null), T('n', 'Local notification', 'a'), T('c', 'Chat page', 'a'), T('o', 'The state of play', 'a'), T('e', 'Chat page colours', 'a')]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  const name = () => p.inputValue('#task-title-input'), loc = async () => (await p.textContent('#loc-trigger-text')).replace(/^.*›/, '').trim();
  const note = async () => (await p.isVisible('#name-trim')) ? (await p.textContent('#name-trim-text')).trim() : '-';
  const start = async (t) => {
    if (await p.isVisible('#task-sheet.open')) { await p.fill('#task-title-input', ''); await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(250); }
    await p.tap('#fab-add-task'); await p.waitForTimeout(200);
    if (await p.isVisible('#btn-draft-discard')) { await p.tap('#btn-draft-discard'); await p.waitForTimeout(150); }
    await p.fill('#task-title-input', t); await p.waitForTimeout(230);
  };
  const sheet = async (place) => { await p.tap('#loc-trigger'); await p.waitForTimeout(100); await p.fill('#loc-dd-search', place); await p.waitForTimeout(100); await p.locator('#loc-dd-list .loc-opt-name', { hasText: new RegExp(`^${place}$`) }).first().tap(); await p.waitForTimeout(150); };
  // The purple suggestion
  for (const [t, want] of [['Local notification', ''], ['Local noti', ''], ['local', ''], ['In the local notification', ''], ['Local notification sound', 'Sound'], ['Sound in local notification', 'Sound'], ['Fix local notification sound', 'Fix local notification sound']]) {
    await start(t); await p.tap('#loc-best'); await p.waitForTimeout(150);
    ok(await name() === want && await loc() === 'Local notification', `suggestion: "${t}" → "${await name()}"`);
  }
  await start('Local noti'); await p.tap('#loc-best'); await p.waitForTimeout(150);
  ok(/^Removed “Local noti”$/.test(await note()) && await p.evaluate(() => document.activeElement.id) === 'task-title-input' && await p.isDisabled('#btn-save-task'), 'name cleared: says so, ready to type');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/name-cleared-by-place.png') });
  await p.tap('#name-trim-undo'); await p.waitForTimeout(100); ok(await name() === 'Local noti' && await loc() === 'Local notification', 'Undo: the text is back, the place stays');
  await start('Local notification'); await p.tap('#loc-best'); await p.waitForTimeout(100); await p.keyboard.type('Sound off'); ok(await name() === 'Sound off' && await note() === '-', 'typing on drops the Undo');
  // The location sheet: the whole name of the place, at the start or the end
  for (const [t, place, want] of [['Local notification sound not playing', 'Local notification', 'Sound not playing'], ['Sound not playing in LOCAL notifications', 'Local notification', 'Sound not playing'], ['Local notification', 'Local notification', ''],
    ['Sound of local notification is off', 'Local notification', 'Sound of local notification is off'], ['Page not loading', 'Chat page', 'Page not loading'], ['Local sound', 'Local notification', 'Local sound'],
    ['The state of play: next steps', 'The state of play', 'Next steps'], ['Chat page: header', 'Chat page', 'Header'], ['Buy milk', 'Chat page', 'Buy milk']]) {
    await start(t); await sheet(place); ok(await name() === want && await loc() === place, `sheet: "${t}" in ${place} → "${await name()}"`);
  }
  await start('Chat page header'); await sheet('Chat page'); ok(await note() === 'Removed “Chat page”', 'sheet: says what went'); await p.tap('#name-trim-undo'); await p.waitForTimeout(100); ok(await name() === 'Chat page header' && await loc() === 'Chat page', 'sheet: Undo');
  // Top level, and an existing task
  await start('Top level idea'); await p.tap('#loc-trigger'); await p.waitForTimeout(100); await p.locator('#loc-dd-list .loc-opt-name', { hasText: /^Top level$/ }).first().tap(); await p.waitForTimeout(150); ok(await name() === 'Top level idea', 'Top level: name untouched');
  await p.fill('#task-title-input', ''); await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(250);
  await p.evaluate(() => window.TreeFlowApp.getState().collapsedTaskIds = {}); await p.evaluate(() => window.TreeFlowApp.render()); await p.waitForTimeout(150);
  await p.evaluate(() => document.querySelector('[aria-label="Edit Chat page colours"]').click()); await p.waitForTimeout(250);
  await sheet('Chat page'); ok(await name() === 'Chat page colours', 'editing: the name never changes: ' + await name());
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
