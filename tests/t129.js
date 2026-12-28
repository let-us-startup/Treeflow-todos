// Search: one flat list of only the tasks that match, in every view, with the text highlighted.
// "Show parents" puts them in the tree under dimmed parents; it's off again for the next search.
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
    s.tagGroups = [{ id: 'g', name: 'Area', tags: [{ id: 'tz', name: 'Zebra team', color: '#22c55e' }] }];
    s.tasks = [T('w', 'Website'), T('a', 'Auth', { parentId: 'w' }), T('f', 'Fix Zebra bug (v1.0)', { parentId: 'a', prioRank: 1 }), T('fk', 'Child of the match', { parentId: 'f' }),
      T('o', 'Other sub', { parentId: 'w' }), T('m', 'Buy milk', { description: 'Long intro text that goes on for a while, then the zebra crossing shop, and more words after it that go on and on' }),
      T('t', 'Tagged one', { tagIds: ['tz'] }), T('d', 'Old zebra', { completed: true, completedAt: 1 })];
    s.collapsedTaskIds = { w: true, a: true }; s.showCompleted = true;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const shown = () => p.$$eval('#task-output .task-row', els => els.filter(e => e.offsetParent).map(e => e.dataset.taskId).sort().join(','));
  const search = async (q) => { await p.fill('#search-input', q); await p.waitForTimeout(250); };
  const visible = (sel) => p.$eval(sel, e => !!e.offsetParent);
  await p.tap('#btn-search-toggle'); await p.waitForTimeout(150);
  ok(!(await visible('#btn-search-parents')), 'nothing typed: no "Show parents"');
  await search('zebra');
  ok(await shown() === 'd,f,m,t', 'Plan: only the matches (name, notes, tag), no parents or subtasks: ' + await shown());
  ok(await p.$$eval('#task-output .task-row', e => e[e.length - 1].dataset.taskId) === 'd', 'a finished match comes last');
  ok(await p.$$eval('#task-output .task-children', e => e.length) === 0, 'flat: nothing nested');
  ok(/Website.*Auth/s.test(await p.textContent('[data-task-id="f"] .row-path')), 'a match shows its path');
  ok(await p.$eval('[data-task-id="f"] .task-title-btn', e => e.textContent + '|' + [...e.querySelectorAll('mark')].map(m => m.textContent)) === 'Fix Zebra bug (v1.0)|Zebra', 'name: matched text highlighted');
  ok(/^…for a while, then the zebra crossing/.test(await p.textContent('[data-task-id="m"] .row-snippet')) && await p.textContent('[data-task-id="m"] .row-snippet mark') === 'zebra', 'notes match: the bit of notes with it highlighted');
  ok(await p.textContent('[data-task-id="t"] .tag-badge mark') === 'Zebra', 'tag match: highlighted on the tag');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/search-flat.png') });
  // Show parents
  await p.tap('#btn-search-parents'); await p.waitForTimeout(200);
  ok(await shown() === 'a,d,f,m,t,w', 'Show parents: Website and Auth too, even though folded: ' + await shown());
  ok(await p.$$eval('.search-context', e => e.map(x => x.dataset.taskId).sort().join()) === 'a,w', 'only the parents are dimmed');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/search-parents.png') });
  await p.tap('#search-clear'); await p.waitForTimeout(200);
  ok(await p.$$eval('mark, .search-context', e => e.length) === 0 && await shown() === 'm,t,w', 'cleared: normal list, still folded as before: ' + await shown());
  await p.tap('#btn-search-toggle'); await search('zebra');
  ok(await shown() === 'd,f,m,t', 'next search is flat again');
  // Text with special characters is taken literally
  await search('(v1.0)');
  ok(await shown() === 'f' && await p.textContent('[data-task-id="f"] mark') === '(v1.0)', 'special characters are plain text');
  await search('nothing here');
  ok(/No matching tasks/.test(await p.textContent('#task-output')), 'no match: says so');
  // Execute (grouped, with Priority) and Recent
  await p.tap('#mode-execute'); await p.waitForTimeout(250); ok(!(await visible('#search-bar')), 'a tab leaves the search');
  await p.tap('#btn-search-toggle'); await search('zebra');
  for (const c of await p.$$eval('#views-bar .view-chip', e => e.map(x => x.textContent.trim()))) {
    await p.locator('#views-bar .view-chip', { hasText: c }).first().tap(); await p.waitForTimeout(200);
    const r = await p.evaluate(() => ({ ids: [...document.querySelectorAll('#task-output .task-row')].map(e => e.dataset.taskId), groups: document.querySelectorAll('#task-output .group-header, #prio-lane').length }));
    ok(r.groups === 0 && r.ids.includes('f') && new Set(r.ids).size === r.ids.length && r.ids.every(i => 'dfmt'.includes(i)), `Execute "${c}": one flat list, each match once: ${r.ids}`);
  }
  await p.tap('#mode-recent'); await p.waitForTimeout(250); await p.tap('#btn-search-toggle'); await search('zebra');
  const acts = await p.$$eval('.act-row', e => e.map(x => x.dataset.actTask)); ok(acts.every(i => 'dfmt'.includes(i)), 'Activity: only the matches: ' + acts);
  // From Activity the search goes along. A parent opens as a normal page, and back is the search again
  await p.tap('#mode-plan'); await p.waitForTimeout(200); ok(await shown() === 'd,f,m,t', 'Plan searches the same words: ' + await shown());
  await p.tap('[data-task-id="f"] .row-path-btn >> nth=0'); await p.waitForTimeout(300);
  ok(/a/.test(await shown()) && /o/.test(await shown()) && !(await visible('#search-bar')), 'inside Website: all of it: ' + await shown());
  await p.tap('#btn-focus-back'); await p.waitForTimeout(300); ok(await shown() === 'd,f,m,t' && await p.inputValue('#search-input') === 'zebra', 'back: the search again');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
