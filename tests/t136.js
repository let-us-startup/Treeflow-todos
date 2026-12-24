// Picking a matched place takes the words that found it out of the task name, with Undo.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('sp', 'Shorebird upgrade'), T('ss', 'Shorebird patch', { parentId: 'sp' }), T('l', 'Login page')];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const name = () => p.inputValue('#task-title-input');
  const loc = async () => (await p.textContent('#loc-trigger-text')).trim();
  const note = async () => (await p.isVisible('#name-trim')) ? (await p.textContent('#name-trim-text')) : '-';
  const open = async (t) => {
    await p.evaluate(() => { const g = document.getElementById('task-sheet'); if (g.classList.contains('open')) document.getElementById('task-sheet-backdrop').click(); Object.keys(localStorage).filter(k => /draft/i.test(k)).forEach(k => localStorage.removeItem(k)); });
    await p.waitForTimeout(250); await p.tap('#fab-add-task'); await p.waitForTimeout(200);
    await p.fill('#task-title-input', t); await p.waitForTimeout(230);
  };
  const S = 'Shorebird upgrade', L = 'Login page';
  for (const [typed, want, place] of [
    ['Shorebird crash on launch', 'Crash on launch', S], ['Fix crash in Shorebird', 'Fix crash', S], ['Fix crash in the shorebird upgrade', 'Fix crash', S],
    ["Shorebird's logo is blurry", 'Logo is blurry', S], ['Shorebird: iOS crash', 'iOS crash', S], ['shorebird - test on Pixel', 'Test on Pixel', S], ['The shorebird crash', 'Crash', S],
    ['Crash on Android (Shorebird)', 'Crash on Android', S], ['Did we test shorebird?', 'Did we test?', S], ['SHOREBIRDS crash', 'Crash', S], ['Shorebird crash after upgrade', 'Crash after', S],
    // in the middle: part of the sentence, left alone
    ['Fix shorebird patch crash', 'Fix shorebird patch crash', 'Shorebird patch'], ['Test login on Safari', 'Test login on Safari', L], ['Crash (Shorebird) on Android', 'Crash (Shorebird) on Android', S],
    ['Shorebird crash when shorebird restarts', 'Crash when shorebird restarts', S],
    ['Shorebird upgrade', '', S], ['Log in slow on Safari', 'Slow on Safari', L], ['Shorebird के लिए टेस्ट', 'के लिए टेस्ट', S], ['Login (new design) for C++', '(new design) for C++', L]]) {
    await open(typed); await p.tap('#loc-best'); await p.waitForTimeout(60);
    ok(await name() === want && await loc() === place, `"${typed}" → "${await name()}" in ${await loc()}`);
  }
  await open('Shorebird upgrade'); await p.tap('#loc-best'); await p.waitForTimeout(150); ok(await name() === '' && await note() === 'Removed “Shorebird upgrade”', 'only the place typed: the name is cleared, ready to type: ' + await note());
  await open('Shorebird crash on launch'); await p.tap('#loc-best'); await p.waitForTimeout(100);
  ok(await note() === 'Removed “Shorebird”', 'says what went: ' + await note());
  ok(await p.evaluate(() => document.activeElement.id) === 'task-title-input', 'still typing in the name');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/name-trim.png') });
  await p.keyboard.type(' today');
  await p.tap('#name-trim-undo'); await p.waitForTimeout(200);
  ok(await name() === 'Shorebird crash on launch today' && await loc() === S && await note() === '-', 'Undo: text back with what was typed since, place kept');
  // From the list: highlighted rows take words out, others don't
  await open('Fix crash in shorebird'); await p.tap('#loc-more'); await p.waitForTimeout(150);
  await p.tap('#loc-dd-list .loc-opt:has-text("Shorebird patch") .loc-opt-name'); await p.waitForTimeout(200);
  ok(await name() === 'Fix crash' && await loc() === 'Shorebird patch' && await note() === 'Removed “shorebird”', 'a match from +N more: ' + await name() + ' / ' + await note());
  await p.fill('#task-title-input', 'Other'); ok(await note() === '-', 'a rewritten name drops the note');
  await p.fill('#task-title-input', 'Shorebird crash'); await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.fill('#loc-dd-search', 'upgrade'); await p.waitForTimeout(100);
  await p.tap('#loc-dd-list .loc-opt:has-text("Shorebird upgrade") .loc-opt-name'); await p.waitForTimeout(200);
  ok(await name() === 'Shorebird crash' && await loc() === S, 'the normal location picker leaves the name alone');
  await open('Shorebird crash'); await p.tap('#loc-best'); await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  ok(await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.title === 'Crash'); return t && t.parentId; }) === 'sp', 'saved with the short name');
  await p.tap('#fab-add-task'); await p.waitForTimeout(250); ok(await note() === '-', 'next task starts clean');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
