// The pinned start place: the place list, its search and the suggestions begin inside one task; everything else is one tap away.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let fails = 0; const errs = [], ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await Promise.all([['phone', { ...devices['iPhone 13'], colorScheme: 'dark' }], ['computer', { viewport: { width: 1280, height: 800 } }]].map(async ([size, opt]) => {
    const p = await (await b.newContext(opt)).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); const wait = (n) => p.waitForTimeout(n), t = (c, m) => ok(c, size + ': ' + m);
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html') + '?demo=1');
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, title, parentId) => ({ id, title, parentId: parentId || null, completed: false, tagIds: [], createdAt: ++n, updatedAt: n, order: n });
      s.tasks = [T('mk', 'Marketing'), T('mk1', 'Diwali poster', 'mk'), T('mk2', 'Guide for customers', 'mk'), T('of', 'Office'), T('app', 'App dev'), T('a1', 'Videos', 'app'), T('ft', 'Features <b>', 'app'),
        T('f1', 'Edit page', 'ft'), T('f1a', 'Due box', 'f1'), T('f2', 'App Guide', 'ft'), T('f2a', 'First steps', 'f2')]; window.TreeFlowApp.render(); });
    const rows = () => p.$$eval('#loc-dd-list .loc-opt-name', l => l.map(e => e.textContent).join(' | ')), place = () => p.textContent('#loc-trigger-text'), name = (x) => `#loc-dd-list .loc-opt-name:text-is("${x}")`;
    const top = () => p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; s.focusHistory = []; window.TreeFlowApp.render(); }); // after a save the app opens the task it went into
    const pin = () => p.evaluate(() => window.TreeFlowApp.getState().startPlace || null), pic = (n) => p.screenshot({ path: path.resolve(__dirname, `../screenshots/t230-${size}-${n}.png`) });
    const arrow = (x) => p.click(`#loc-dd-list .loc-opt:not(.recent):has(> .loc-opt-name:text-is("${x}")) .loc-twisty`);
    const add = async () => { await p.click('#fab-add-task'); await wait(350); }, open = async () => { await p.click('#loc-trigger'); await wait(100); }, find = async (q) => { await p.fill('#loc-dd-search', q); await wait(120); }, shut = async () => { await p.evaluate(() => document.querySelector('#sheet-grab').click()); await wait(350); };
    await add(); await open(); t(!(await p.isVisible('#loc-tabs')) && /Top level/.test(await rows()), 'nothing pinned: as before'); t(!(await p.$('.loc-pin')), 'no pin on closed tasks');
    await arrow('App dev'); await arrow('Features <b>'); await p.click('[data-pin="ft"]'); await wait(100);
    t(await pin() === 'ft' && /^Features <b> \| (Edit page \| App Guide|App Guide \| Edit page) \| Add here$/.test(await rows()), 'pinned: the list starts there: ' + await rows()); t(/now starts in/.test(await p.textContent('#toast')), 'told so'); await pic('pinned');
    await p.click('#toast button'); await wait(100); t(await pin() === null, 'Undo'); if (!(await p.isVisible('#loc-dropdown'))) await open();
    if (!(await p.$('[data-pin="ft"]'))) { if (!(await p.$('[data-pin="app"]'))) await arrow('App dev'); await arrow('Features <b>'); } await p.click('[data-pin="ft"]'); await wait(100); await shut();
    await p.reload(); await wait(300); t(await pin() === 'ft', 'kept after a reload');
    await add(); t(await place() === 'App dev›Features <b>', 'a new task is already there: ' + await place()); await open(); t(await p.getAttribute('#loc-dd-search', 'placeholder') === 'Search in Features <b>', 'the search says where');
    await arrow('Features <b>'); t(await rows() === 'Features <b>', 'it folds'); await arrow('Features <b>');
    await find('guide'); t(await rows() === 'App dev | Features <b> | App Guide | 1 more outside Features <b> · Show | Create “guide” in App dev › Features <b>', 'search inside it first: ' + await rows()); await pic('search');
    await p.click('.loc-outside button'); await wait(80); t(/Guide for customers/.test(await rows()) && /App Guide/.test(await rows()) && await p.getAttribute('#loc-tab-all', 'aria-pressed') === 'true', 'Show: everywhere'); await p.click('#loc-tab-pin'); await wait(80); t(!/customers/.test(await rows()), 'and back');
    await p.press('#loc-dd-search', 'Enter'); await wait(150); t(await place() === 'Features <b>›App Guide', 'Enter picks the match: ' + await place());
    await open(); await find('poster'); t(/^Nothing in Features <b>\. Found in other places:$/.test(await p.textContent('.loc-dd-note')) && /Marketing \| Diwali poster/.test(await rows()), 'nothing inside: other places by themselves'); await pic('none');
    await p.press('#loc-dd-search', 'Enter'); await wait(150); t(await place() === 'Marketing›Diwali poster', 'Enter picks the right one below the note: ' + await place());
    await open(); await find('zzzz'); t(!(await p.$('.loc-dd-note')) && /^Create “zzzz”/.test(await rows()), 'nothing anywhere: only Create'); await find('');
    await p.click('#loc-tab-all'); await wait(80); t(/Top level/.test(await rows()) && /Office/.test(await rows()), 'Everywhere: the whole list'); await pic('all'); await p.click(name('Office')); await wait(150); t(await place() === 'Office', 'picked outside');
    await p.fill('#task-title-input', 'Pay rent'); await p.click('#btn-save-task'); await wait(400); await top(); await add(); t(await place() === 'App dev›Features <b>', 'the next one starts there again: ' + await place());
    await p.fill('#task-title-input', 'Guide is not opening'); await wait(300); t(/App Guide/.test(await p.textContent('#loc-tree')) && !/customers/.test(await p.textContent('#loc-tree')) && await p.isVisible('#loc-all'), 'suggestions inside it first'); await pic('name');
    await p.click('#loc-all'); await wait(250); t(/customers/.test(await p.textContent('#loc-tree')), 'Everywhere for the suggestions');
    await p.fill('#task-title-input', 'poster colours'); await wait(300); t(/Diwali poster/.test(await p.textContent('#loc-tree')), 'nothing inside: suggestions from other places');
    await p.fill('#task-title-input', 'Inside'); await open(); await p.click(name('Edit page')); await wait(100); await p.click('#btn-save-task'); await wait(400); await top(); await add(); t(await place() === 'Features <b>›Edit page', 'the last place inside it stays: ' + await place()); await shut(); await top();
    await p.click('.task-row[data-task-id="mk"] [aria-label^="Edit"]'); await wait(350); await open(); t(await p.getAttribute('#loc-tab-all', 'aria-pressed') === 'true', 'a task that is elsewhere: the whole list'); await shut();
    t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
    await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'ft'); t.completed = true; window.TreeFlowApp.render(); }); await add(); await open(); t(!(await p.isVisible('#loc-tabs')) && /Top level/.test(await rows()), 'done: as if not pinned'); await shut();
    await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'ft'); t.completed = false; window.TreeFlowApp.render(); }); await add(); await open(); await p.click('[data-pin="ft"]'); await wait(80); t(await pin() === null && !(await p.isVisible('#loc-tabs')) && /no longer/.test(await p.textContent('#toast')), 'a second tap removes it'); await p.close();
  }));
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs)); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
