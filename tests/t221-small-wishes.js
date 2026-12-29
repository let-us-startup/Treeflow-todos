// Status box in groups; Activity opens on Recents and has the views in an opened task; a group sorted its own way; a task over several days splits its time.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }); c.setDefaultTimeout(8000); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; }, wait = (ms = 250) => p.waitForTimeout(ms);
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
  const set = async (list) => { await p.evaluate((list) => {
    const s = window.TreeFlowApp.getState(), n = Date.now(), iso = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); };
    s.tasks = list.map(({ s: st, d, ...x }, i) => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n + i, order: i, dueDate: d === undefined ? '' : iso(d), startDate: st === undefined ? '' : iso(st), ...x }));
    s.statusList = [{ id: 'open', name: 'Open', color: '#999' }, { id: 'todo', name: 'Todo', color: '#38bdf8' }, { id: 'later', name: 'Later', color: '#999', later: true }, { id: 'rev', name: 'Review', color: '#f59e0b', done: true }, { id: 'closed', name: 'Closed', color: '#10b981' }];
    document.getElementById('mode-execute').click(); s.focusedTaskId = null; s.groupByPrimary = 'timeline'; s.groupBySecondary = 'none'; s.groupOpts = []; s.collapsedGroupKeys = { 'timeline::tomorrow': false, 'timeline::week': false, 'timeline::later': false }; s.groupExpansionInitialized = true; s.showCompleted = false; window.TreeFlowApp.render();
  }, list); await wait(); };
  const sec = (k) => p.locator(`#task-output .group-section[data-bucket="${k}"]`), pill = async (k) => (await sec(k).locator('.est-pill').first().innerText()).replace(/\s+/g, ' ').trim(), rows = (k) => sec(k).locator('.task-row').evaluateAll(l => l.map(e => e.dataset.taskId).join());
  // Several days
  await set([{ id: 'r', s: -2, d: 3, estimateMin: 240 }, { id: 'one', d: 0, estimateMin: 30 }, { id: 'long', s: 0, d: 9, estimateMin: 600 }, { id: 'late', s: -5, d: -1, estimateMin: 60 }, { id: 'last', s: -5, d: 0, estimateMin: 60 }]);
  ok(await pill('timeline::today') === '3h 30m' , 'Today: a day of each, and all of what ends today: ' + await pill('timeline::today')); ok(await pill('timeline::tomorrow') === '2h', 'Tomorrow: ' + await pill('timeline::tomorrow'));
  ok(await pill('timeline::week') === '8h', 'This Week: ' + await pill('timeline::week')); ok(await pill('timeline::later') === '2h', 'Later: ' + await pill('timeline::later')); ok(await pill('timeline::overdue') === '1h', 'Overdue: all of it');
  const r = await sec('timeline::today').locator('.task-row[data-task-id="r"]').innerText(); ok(/4h/.test(r) && /1h a day/.test(r), 'the card says both'); ok(!/a day/.test(await sec('timeline::today').locator('.task-row[data-task-id="last"]').innerText()), 'not on its last day'); await p.screenshot({ path: 'screenshots/t221-days.png' });
  // One group sorted
  await set([{ id: 'x', d: 0, estimateMin: 60 }, { id: 'y', d: 0, estimateMin: 15 }, { id: 'z', d: 0, estimateMin: 30 }, { id: 'v', d: 1, estimateMin: 60 }, { id: 'w', d: 1, estimateMin: 15 }]);
  await sec('timeline::today').locator('.group-menu-btn').click(); await wait(); ok(/Sort this group\s*Like the rest of the view/.test(await p.innerText('#group-sort')), 'in the ⋯ menu'); await p.click('#group-sort'); await wait(); await p.screenshot({ path: 'screenshots/t221-sort.png' }); await p.click('#pick-backdrop .pick-item:has-text("Estimate (Shortest)")'); await wait();
  ok(await rows('timeline::today') === 'y,z,x' && await rows('timeline::tomorrow') === 'v,w', 'only this group: ' + await rows('timeline::today') + ' / ' + await rows('timeline::tomorrow'));
  await sec('timeline::today').locator('.group-menu-btn').click(); await wait(); ok(/Estimate \(Shortest\)/.test(await p.innerText('#group-sort')), 'the menu says how'); await p.click('#group-sort'); await wait(); await p.click('#pick-backdrop .pick-item:has-text("Like the rest")'); await wait(); ok(await rows('timeline::today') === 'x,y,z', 'and back');
  // Status box
  await sec('timeline::today').locator('.task-row[data-task-id="x"] .task-checkbox').click(); await wait(); const heads = (await p.locator('#pick-backdrop .pick-head').allInnerTexts()).join(); ok(heads === 'Active,Later,Done,Not now', 'status groups: ' + heads); await p.screenshot({ path: 'screenshots/t221-status.png' }); await p.click('#pick-backdrop [aria-label="Close"]'); await wait();
  // Activity
  await p.click('#mode-recent'); await wait(); ok((await p.innerText('[data-act-type].active')) === 'Recents', 'Activity opens on Recents'); await p.click('[data-act-type="completed"]'); await wait(); await p.click('#mode-recent'); await wait(); ok((await p.innerText('[data-act-type].active')) === 'Completed', 'your choice stays while you are there'); await p.click('[data-act-type="recents"]'); await wait();
  await p.locator('#task-output .task-row[data-task-id="x"] .task-title-btn').click(); await wait(400); ok(await p.isVisible('#views-bar') && /^Tree/.test(await p.innerText('#views-bar')), 'an opened task has the views'); await p.screenshot({ path: 'screenshots/t221-views.png' });
  await p.click('#views-bar .view-chip:has-text("Timeline")'); await wait(400); ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'x', 'another view, the same task'); await p.click('#btn-focus-back, .focused-root-path button'); await wait(400); ok(await p.isVisible('.act-types'), 'back leads to Activity');
  ok(!errs.length, 'no errors ' + errs.join()); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
