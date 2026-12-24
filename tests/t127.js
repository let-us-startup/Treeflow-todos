// While typing a new task: the best matching place beside In (parents before subtasks), and the rest in the location sheet's tree.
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
    s.tasks = [T('w', 'App dev planning'), T('sk', 'Shorebird upgrade on old iOS phones', { parentId: 'w', updatedAt: 9 }), T('sp', 'Shorebird upgrade'), T('ss', 'Shorebird upgrade crash', { parentId: 'sp', updatedAt: 9 }),
      T('l', 'Login page', { isFolder: true }), T('f', 'Fix login bug', { parentId: 'l' }), T('d', 'Login fails on Safari', { completed: true, completedAt: 1 }), T('m', 'Buy milk <b>now</b>'), T('fx', 'Fix')];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const vis = async (id) => (await p.isVisible(id)) ? (await p.textContent(id)).trim() : '-';
  const sug = async () => await vis('#loc-best') + ' ' + await vis('#loc-more');
  const type = async (t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(260); };
  const loc = async () => (await p.textContent('#loc-trigger-text')).trim();
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await sug() === '- -', 'empty title: nothing');
  await type('Fix the thing now please'); ok(!/→Fix/.test(await sug()), 'common words alone suggest nothing useful: ' + await sug());
  await type('Book dentist'); ok(await sug() === '- -', 'no match: nothing');
  await type('shorebird upgrade crash');
  ok(await sug() === '→Shorebird upgrade +2 more', 'parent first, though the subtask is an exact match: ' + await sug());
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-suggest.png') });
  await p.tap('#loc-best'); await p.waitForTimeout(260);
  ok(await loc() === 'Shorebird upgrade' && await p.inputValue('#task-title-input') === 'Crash', 'one tap sets the place, its words leave the name');
  ok(await p.evaluate(() => document.activeElement.id) === 'task-title-input', 'still typing in the name');
  ok(await sug() === '- 1 match', 'then only the list is offered: ' + await sug());
  await type('the log in page is slow');
  ok(await vis('#loc-best') === '→Login page', 'a different name gets a new suggestion: ' + await sug());
  await p.tap('#btn-draft-discard').catch(() => {});
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.evaluate(() => localStorage.removeItem('treeflow_draft_create')); await p.reload(); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  if (await p.isVisible('#btn-draft-discard')) { await p.tap('#btn-draft-discard'); await p.waitForTimeout(200); if (!(await p.isVisible('#task-title-input'))) { await p.tap('#fab-add-task'); await p.waitForTimeout(250); } }
  await type('logins are slow');
  ok(await sug() === '→Login page +1 more', 'folders count, done tasks don\'t: ' + await sug());
  await type('shorebird upgrade crash');
  await p.tap('#loc-more'); await p.waitForTimeout(200);
  const rows = () => p.$$eval('#loc-dd-list .loc-opt', e => e.map(x => x.getAttribute('aria-level') + ':' + x.querySelector('.loc-opt-name').textContent).join(' | '));
  ok(await rows() === '1:App dev planning | 2:Shorebird upgrade on old iOS phones | 1:Shorebird upgrade | 2:Shorebird upgrade crash', 'the location sheet, in the tree: ' + await rows());
  ok(await p.inputValue('#loc-dd-search') === 'shorebird upgrade crash' && await p.$$eval('#loc-dd-list mark', e => e.length) === 7, 'already searched, words marked ' + await p.$$eval('#loc-dd-list mark', e => e.length));
  ok(await p.textContent('#loc-dd-list .loc-opt.kb .loc-opt-name') === 'Shorebird upgrade', 'the parent is the one Enter picks');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-matches.png') });
  // ↗ opens a match; the new task waits
  await p.tap('#loc-dd-list .loc-opt:has-text("upgrade crash") .loc-row-open'); await p.waitForTimeout(300);
  ok(await p.inputValue('#task-title-input') === 'Shorebird upgrade crash' && await sug() === '- -', '↗ opens that task; no suggestions when editing');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.tap('#fab-add-task'); await p.waitForTimeout(400);
  ok(await p.inputValue('#task-title-input') === 'shorebird upgrade crash' && /Shorebird upgrade/.test(await sug()), 'the new task is still there');
  await p.tap('#loc-more'); await p.waitForTimeout(200);
  await p.fill('#loc-dd-search', 'milk'); await p.waitForTimeout(150);
  ok(/Buy milk <b>now<\/b>/.test(await rows()) && !(await p.$('.loc-row-open')), 'editing the search is the normal search');
  await p.keyboard.press('Escape'); await p.tap('#loc-more'); await p.waitForTimeout(200);
  await p.tap('#loc-dd-list .loc-opt:has-text("old iOS") .loc-opt-name'); await p.waitForTimeout(260);
  ok(/old iOS/.test(await loc()), 'a row in the tree sets the place');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Crash').parentId) === 'sk', 'saved there');
  await p.tap('#fab-add-task'); await p.waitForTimeout(250); await type('milk');
  ok(await vis('#loc-best') === '→Buy milk <b>now</b>', 'names shown as text');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits the phone');
  // Several tasks in a row, and a place picked by hand before typing
  await p.tap('#loc-best'); await p.fill('#task-title-input', 'one'); await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  for (const n of ['first', 'second', 'third']) {
    await p.tap('#fab-add-task'); await p.waitForTimeout(250); await type('login ' + n);
    ok(await vis('#loc-best') === '→Login page' || await loc() === 'Login page', n + ' task in a row: ' + await sug() + ' in ' + await loc());
    await p.tap('#loc-trigger'); await p.waitForTimeout(100); await p.fill('#loc-dd-search', 'planning'); await p.waitForTimeout(80);
    await p.tap('#loc-dd-list .loc-opt:has-text("App dev") .loc-opt-name'); await p.waitForTimeout(260);
    ok(await vis('#loc-best') === '-', 'just picked by hand: not second-guessed');
    await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  }
  await p.tap('#fab-add-task'); await p.waitForTimeout(250); await p.tap('#loc-trigger'); await p.waitForTimeout(100); await p.fill('#loc-dd-search', 'planning'); await p.waitForTimeout(80);
  await p.tap('#loc-dd-list .loc-opt:has-text("App dev") .loc-opt-name'); await p.waitForTimeout(200); await type('milk');
  ok(/^→Buy milk/.test(await vis('#loc-best')), 'place picked before typing: still suggests ' + await sug());
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
