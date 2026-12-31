// Recents in Activity: one list of full task cards, the latest thing that happened first.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 800 }, colorScheme: 'dark' })).newPage();
  await p.clock.install({ time: new Date('2026-12-17T15:00:00') });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const wait = async (ms) => { await p.clock.runFor(ms); };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(), now = Date.now(), H = 3600000, D = 24 * H; s.promptTimeTag = false;
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [] }, x);
    s.tasks = [T('old', 'Old idea', { createdAt: now - 20 * D, updatedAt: now - 20 * D }), T('wk', 'Edited this week', { createdAt: now - 30 * D, updatedAt: now - 3 * D }),
      T('y', 'Finished yesterday', { createdAt: now - 10 * D, updatedAt: now - D, completed: true, completedAt: now - D }), T('n', 'Made today', { createdAt: now - 2 * H, updatedAt: now - 2 * H }),
      T('o', 'Opened one', { createdAt: now - 40 * D, updatedAt: now - 40 * D }), T('c', 'Child', { parentId: 'n', createdAt: now - 3 * H, updatedAt: now - 3 * H })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await wait(300);
  await p.tap('#mode-plan'); await wait(200);
  await p.tap('#task-output .task-row[data-task-id="o"] .task-title-btn'); await wait(300); await p.tap('#btn-focus-back'); await wait(200);
  await p.tap('#mode-recent'); await wait(300);
  const chips = await p.$$eval('.act-types .view-chip', e => e.map(x => x.textContent.trim()).join(','));
  ok(/^All,Recents,Completed/.test(chips) && await p.locator('.act-types .active').textContent() === 'Recents', 'a Recents chip after All; Activity starts on Recents: ' + chips);
  const recents = async () => { await p.tap('[data-act-type="recents"]'); await wait(200); };
  await recents();
  const items = () => p.$$eval('#task-output > .task-list .task-row', els => els.map(e => e.querySelector('.task-title-btn').textContent.trim() + ' — ' + (e.querySelector('.row-activity') || { textContent: '' }).textContent));
  const names = async () => (await items()).map(x => x.split(' — ')[0]).join();
  const l = await items(); console.log(l.join('\n'));
  ok(await names() === 'Opened one,Made today,Child,Finished yesterday,Edited this week,Old idea' && !(await p.$('.act-day')), 'one list, newest first, no day headings');
  ok(/Opened · just now$/.test(l[0]) && /Created · \d{1,2}:\d{2}/.test(l[1]) && /Completed · Yesterday 3:00 PM$/.test(l[3]) && /Edited · Dec 14$/.test(l[4]), 'each says what happened and when');
  ok(await p.locator('#task-output .task-row[data-task-id="c"] .row-path').innerText() === 'Made today', 'with its path');
  ok(await p.evaluate(() => { const r = document.querySelector('#task-output .task-row[data-task-id="wk"]'), m = r.querySelector('.row-made'), c = r.querySelector('.task-meta-line'); return /^Created · /.test(m.textContent) && m.getBoundingClientRect().top >= c.getBoundingClientRect().bottom; }), 'who made it and when, at the bottom of the card');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/recents.png') });
  // The ✓ button
  ok(await p.isVisible('#list-more:has(#btn-done-toggle:not([hidden]):not([style*=none])) #btn-list-more'), 'the ✓ button is here'); await p.tap('#btn-list-more'); await p.tap('#btn-done-toggle'); await wait(200); ok(!/Finished yesterday/.test(await names()), 'and hides completed: ' + await names()); await p.tap('#btn-list-more'); await p.tap('#btn-done-toggle'); await wait(200); ok(/Finished yesterday/.test(await names()), 'and shows them');
  // Work on a card right here
  await p.tap('#task-output .task-row[data-task-id="old"] [title="Edit task"]'); await wait(300); await p.fill('#task-title-input', 'Old idea, better'); await p.tap('#btn-save-task'); await wait(400);
  ok(/^Old idea, better/.test(await names()), 'edited here: jumps to the top: ' + await names());
  ok(await p.evaluate(() => window.TreeFlowApp.getState().sortBy) === 'manual', 'the view\'s own settings are untouched');
  // Open a task and come back
  await p.tap('#task-output .task-row[data-task-id="wk"] .task-title-btn'); await wait(300); await p.tap('#btn-focus-back'); await wait(300);
  ok(/^Edited this week/.test(await names()), 'opened and back: still Recents, now on top: ' + await names());
  // Search, the other chips, another mode
  await p.evaluate(() => { window.TreeFlowApp.getState().searchQuery = 'idea'; window.TreeFlowApp.render(); }); ok(await names() === 'Old idea, better', 'search works: ' + await names()); await p.evaluate(() => { window.TreeFlowApp.getState().searchQuery = ''; window.TreeFlowApp.render(); });
  await p.tap('[data-act-type="created"]'); await wait(200); ok(await p.locator('.act-day').count() > 0 && await p.locator('#task-output .task-row').count() === 0 && !(await p.isVisible('#list-more:has(#btn-done-toggle:not([hidden]):not([style*=none])) #btn-list-more')), 'the other chips are as before');
  await recents(); await p.tap('#mode-plan'); await wait(200); ok(await p.locator('.row-activity').count() === 0, 'Plan has no such lines'); await p.tap('#mode-recent'); await wait(200); ok(await p.locator('.act-types .active').textContent() === 'Recents' && (await items()).length === 5, 'keeps the chip you picked (completed stay hidden, as you left them)');
  await p.reload(); await wait(300); await p.tap('#mode-recent'); await wait(200); ok(await p.locator('.act-types .active').textContent() === 'Recents', 'after a refresh: Recents');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
