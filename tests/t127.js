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
  const vis = async (id) => (await p.isVisible(id)) ? (id === '#loc-best' ? '→' : '') + (await p.textContent(id === '#loc-best' ? '#loc-best .loc-best-name' : id)).trim() : '-';
  const sug = async () => await vis('#loc-best') + ' ' + await vis('#loc-more');
  const type = async (t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(260); };
  const loc = async () => (await p.textContent('#loc-trigger-text')).replace(/^.*›/, '').trim();
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(await sug() === '- -', 'empty title: nothing');
  await type('Fix the thing now please'); ok(!/→Fix/.test(await sug()), 'common words alone suggest nothing useful: ' + await sug());
  await type('Book dentist'); ok(await sug() === '- -', 'no match: nothing');
  await type('shorebird upgrade slow');
  ok(await sug() === '→Shorebird upgrade +1 more' && await p.isVisible('#loc-second'), 'the feature first, a second one, the rest behind "more": ' + await sug());
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-suggest.png') });
  await p.tap('#loc-best'); await p.waitForTimeout(260);
  ok(await loc() === 'Shorebird upgrade' && await p.inputValue('#task-title-input') === 'Slow', 'one tap sets the place, its words leave the name');
  ok(await p.evaluate(() => document.activeElement.id) === 'task-title-input', 'still typing in the name');
  await type('the log in page is slow');
  ok(/^Shorebird upgrade/.test(await p.textContent('.loc-up.now .loc-up-name')) && await loc() === 'Shorebird upgrade', 'place chosen: it stays, with a tick, whatever the name');
  await p.tap('#btn-draft-discard').catch(() => {});
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.evaluate(() => localStorage.removeItem('treeflow_draft_create')); await p.reload(); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  if (await p.isVisible('#btn-draft-discard')) { await p.tap('#btn-draft-discard'); await p.waitForTimeout(200); if (!(await p.isVisible('#task-title-input'))) { await p.tap('#fab-add-task'); await p.waitForTimeout(250); } }
  await type('logins are slow');
  ok(await sug() === '→Login page -' && (await p.textContent('#loc-second .loc-best-name')) === 'Fix login bug', 'folders count, done tasks don\'t: ' + await sug());
  await type('shorebird upgrade slow');
  await p.tap('#loc-more'); await p.waitForTimeout(200);
  const rows = () => p.$$eval('#loc-dd-list .loc-opt:not(.create)', e => e.map(x => x.getAttribute('aria-level') + ':' + x.querySelector('.loc-opt-name').textContent).join(' | '));
  const html = () => p.$eval('#loc-dd-list', e => e.innerHTML);
  ok(await rows() === '1:Shorebird upgrade | 2:Shorebird upgrade crash | 1:App dev planning | 2:Shorebird upgrade on old iOS phones', 'the location sheet, a card for each top task, the best first: ' + await rows());
  ok(await p.inputValue('#loc-dd-search') === 'shorebird upgrade' && await p.$$eval('#loc-dd-list mark', e => e.map(x => x.textContent).join()) === 'Shorebird upgrade,Shorebird upgrade,Shorebird upgrade', 'searched for the part that was found, marked');
  ok(await p.textContent('#loc-dd-list .loc-opt.kb .loc-opt-name') === 'Shorebird upgrade', 'the best one is the one Enter picks');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-matches.png') });
  // The same words typed in the location box by hand: the same sheet
  const fromName = await html();
  await p.keyboard.press('Escape'); await p.tap('#loc-trigger'); await p.waitForTimeout(150); await p.fill('#loc-dd-search', 'shorebird upgrade'); await p.waitForTimeout(150);
  ok(await html() === fromName && !(await p.$('#loc-dd-list .loc-row-open')), 'the location box gives exactly the same list, no ↗');
  await p.fill('#loc-dd-search', 'milk'); await p.waitForTimeout(150);
  ok(/Buy milk <b>now<\/b>/.test(await rows()), 'any other search there');
  await p.fill('#loc-dd-search', 'orebir'); await p.waitForTimeout(150);
  ok((await rows()).split(' | ').length === 4, 'part of a word still works in the box');
  await p.keyboard.press('Escape'); await p.tap('#loc-more'); await p.waitForTimeout(200);
  await p.tap('#loc-dd-list .loc-opt:has-text("old iOS") .loc-opt-name'); await p.waitForTimeout(260);
  ok(/old iOS/.test(await loc()), 'a row in the tree sets the place');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Slow').parentId) === 'sk', 'saved there');
  await p.tap('#fab-add-task'); await p.waitForTimeout(250); await type('milk');
  ok(await vis('#loc-best') === '→Buy milk <b>now</b>', 'names shown as text');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits the phone');
  // Several tasks in a row, and a place picked by hand before typing
  await p.tap('#loc-best'); await p.fill('#task-title-input', 'one'); await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  for (const n of ['first', 'second', 'third']) {
    await p.tap('#fab-add-task'); await p.waitForTimeout(250); await type('login ' + n);
    ok(await vis('#loc-best') === '→Login page' || await loc() === 'Login page', n + ' task in a row: ' + await sug() + ' in ' + await loc());
    await p.tap('#loc-trigger'); await p.waitForTimeout(100); await p.fill('#loc-dd-search', 'planning'); await p.waitForTimeout(80);
    await p.tap('#loc-dd-list .loc-opt:has-text("App dev") .loc-opt-name'); await p.waitForTimeout(260);
    ok(await loc() === 'App dev planning' && (await vis('#loc-best') === '-' || await p.isVisible('.loc-up.now')), 'picked by hand: it stays, only places inside it are offered');
    await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  }
  await p.tap('#fab-add-task'); await p.waitForTimeout(250); await p.tap('#loc-trigger'); await p.waitForTimeout(100); await p.fill('#loc-dd-search', 'planning'); await p.waitForTimeout(80);
  await p.tap('#loc-dd-list .loc-opt:has-text("App dev") .loc-opt-name'); await p.waitForTimeout(200); await type('milk');
  ok(!(await p.isVisible('#loc-suggest')), 'place picked before typing: no suggestions');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
