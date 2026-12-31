// "Hide for a few hours": out of Execute and Priority until then, "Show" at the end of each group and of Priority, back by itself.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }); c.setDefaultTimeout(8000); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; }, wait = (ms = 250) => p.waitForTimeout(ms);
  await p.clock.install({ time: new Date(new Date().setHours(11, 0, 0, 0)) });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
  const set = async (list, group = 'timeline') => { await p.evaluate(({ list, group }) => {
    const s = window.TreeFlowApp.getState(), n = Date.now(), today = new Date().toLocaleDateString('en-CA');
    s.tasks = list.map((x, i) => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n, order: i, dueDate: today, startDate: '', estimateMin: 60, ...x }));
    s.snoozed = {}; s.focusedTaskId = null; s.showCompleted = false; document.getElementById('mode-execute').click(); s.showPriority = true; s.groupByPrimary = group; s.groupBySecondary = 'none'; s.collapsedGroupKeys = {}; window.TreeFlowApp.render();
  }, { list, group }); await wait(); };
  const groups = p.locator('#task-output .group-section:not(.extra-group)'), inGroups = (id) => groups.locator(`.task-row[data-task-id="${id}"]`).count(), lane = p.locator('#prio-lane'), inLane = (id) => lane.locator(`.task-row[data-task-id="${id}"]`).count();
  const any = (id) => p.locator(`#task-output .task-row[data-task-id="${id}"]`).first(), pick = async (n) => { await p.click(`#pick-backdrop .pick-item:has(.pick-name:text-is("${n}"))`); await wait(); };
  const hide = async (id, n = '2 hours') => { await any(id).locator('.task-checkbox').click(); await wait(); await p.click('#pick-snooze'); await wait(); await pick(n); };
  await set([{ id: 'a' }, { id: 'kid', parentId: 'a' }, { id: 'b' }, { id: 'p1', prioRank: 1 }, { id: 'p2', prioRank: 2 }]);
  await any('a').locator('.task-checkbox').click(); await wait(); ok(/Hide for a few hours\s*Comes back by itself/.test(await p.innerText('#pick-snooze')), 'in the status box'); await p.click('#pick-snooze'); await wait();
  ok(/2 hours\s*Back at 1:00/.test(await p.innerText('#pick-backdrop')), 'says when it is back'); await p.screenshot({ path: 'screenshots/t220-hours.png' }); await pick('2 hours');
  ok(!(await inGroups('a')) && !(await inGroups('kid')) && await inGroups('b') === 1, 'it and its subtask are out of the group'); ok(/Hidden until 1:00/.test(await p.innerText('#toast')), await p.innerText('#toast'));
  await p.click('#toast button'); await wait(); ok(await inGroups('a') === 1, 'Undo'); await hide('a');
  const line = groups.locator('.snooze-line').first(); ok(/1 hidden for now · Show/.test(await line.innerText()), await line.innerText()); ok(/^4 tasks · 4h/.test(await p.textContent('#task-count-pill')), 'still in the total of a list by date, as in the Team tab: ' + await p.textContent('#task-count-pill'));
  await line.click(); await wait(); ok(await inGroups('a') === 1 && /until 1:00.*Unhide/.test(await any('a').innerText()), 'Show: there, with its time'); await p.screenshot({ path: 'screenshots/t220-shown.png' });
  await any('a').locator('[data-unsnooze]').click(); await wait(); ok(await inGroups('a') === 1 && !(await groups.locator('.snooze-line').count()), 'Unhide: back in its place');
  // Priority: the next one moves up
  await lane.locator('.task-row[data-task-id="p1"] [title="Priority options"]').click(); await wait(); await p.click('.prio-menu button:has-text("Hide for a few hours")'); await wait(); await pick('3 hours');
  ok(!(await inLane('p1')) && /Do now/.test(await lane.locator('.task-row[data-task-id="p2"]').innerText()), 'out of Priority, the next is Do now'); ok(/1 hidden for now/.test(await lane.innerText()), 'the line is in Priority too'); ok(!(await p.locator('#prio-done-toggle').count()), 'not counted as done');
  await lane.locator('.snooze-line').click(); await wait(); ok(await inLane('p1') === 1, 'Show in Priority'); await p.screenshot({ path: 'screenshots/t220-prio.png' });
  await hide('p2'); ok(/Nothing in Priority right now/.test(await lane.innerText()) && /2 hidden for now/.test(await lane.innerText()), 'all hidden: says so');
  await lane.locator('.task-row[data-task-id="p1"] [title="Priority options"]').click(); await wait(); await p.click('.prio-menu button:has-text("Unhide")'); await wait(); ok(/Do now/.test(await lane.locator('.task-row[data-task-id="p1"]').innerText()), 'Unhide in the ★ menu');
  // Plan and search still have it; opened, its subtasks show
  await hide('a'); await p.click('#mode-plan'); await wait(); ok(await any('a').isVisible() && /Unhide/.test(await any('a').innerText()), 'Plan shows it, marked');
  await any('a').locator('.task-title-btn').click(); await wait(400); ok(await any('kid').isVisible(), 'opened: its subtasks'); ok(await p.isVisible('.focused-root-chips [data-unsnooze]'), 'its page can unhide it'); await p.screenshot({ path: 'screenshots/t220-page.png' });
  await p.click('.focused-root-chips [data-unsnooze]'); await wait(); ok(!(await p.locator('[data-unsnooze]').count()), 'unhidden there');
  // Custom time: hours and minutes of your own; no notification switch without a team
  await set([{ id: 'a' }, { id: 'b' }]); await any('a').locator('.task-checkbox').click(); await wait(); await p.click('#pick-snooze'); await wait(); ok(!(await p.isVisible('#hide-own-h')) && !(await p.locator('#hide-tell').count()), 'custom time is closed at first');
  await p.click('#hide-own-btn'); ok(/Hide until 3:00/.test(await p.innerText('#hide-own-go')), await p.innerText('#hide-own-go')); await p.selectOption('#hide-own-h', '0'); ok(await p.isDisabled('#hide-own-go'), 'no time: nothing to hide for'); await p.selectOption('#hide-own-m', '45'); ok(/Hide until 11:4\d/.test(await p.innerText('#hide-own-go')), 'only minutes: ' + await p.innerText('#hide-own-go'));
  await p.selectOption('#hide-own-h', '50'); ok(/Hide until (Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(await p.innerText('#hide-own-go')), 'days ahead: ' + await p.innerText('#hide-own-go')); await p.selectOption('#hide-own-h', '6'); await p.selectOption('#hide-own-m', '30'); await p.screenshot({ path: 'screenshots/t225-own.png' });
  await p.click('#hide-own-go'); await wait(); ok(!(await inGroups('a')) && /Hidden until 5:3/.test(await p.innerText('#toast')), 'hidden for 6 and a half hours: ' + await p.innerText('#toast')); ok(await p.evaluate(() => Math.round((window.TreeFlowApp.getState().snoozed.a - Date.now()) / 60000)) >= 389, 'as long as chosen');
  // A low screen: the box never goes past the top
  const vp = p.viewportSize(); await p.setViewportSize({ width: 393, height: 420 }); await any('b').locator('.task-checkbox').click(); await wait(); await p.click('#pick-snooze'); await wait(); await p.click('#hide-own-btn'); ok((await p.locator('#pick-backdrop .modal').boundingBox()).y >= 0, 'its top stays on the screen'); await p.locator('#pick-backdrop .icon-btn').click(); await p.setViewportSize(vp);
  // By itself, while TreeFlow stays open
  await set([{ id: 'a' }, { id: 'b' }]); await hide('a', '1 hour'); ok(!(await inGroups('a')), 'gone'); await p.clock.fastForward(55 * 60000); await wait(); ok(!(await inGroups('a')), 'still gone after 55 minutes'); await p.clock.fastForward(6 * 60000); await wait(400); ok(await inGroups('a') === 1, 'back after the hour');
  // Kept after a reload; past midnight says tomorrow
  await hide('b', '8 hours'); await wait(600); await p.reload(); await wait(500); ok(await p.evaluate(() => window.TreeFlowApp.getState().snoozed.b > Date.now()), 'kept after a reload'); await p.clock.setFixedTime(new Date(new Date().setHours(22, 0, 0, 0)));
  // Without groups, and a group where everything is hidden
  await set([{ id: 'a' }, { id: 'kid', parentId: 'a' }, { id: 'b' }], 'none'); await any('a').locator('.task-checkbox').click(); await wait(); await p.click('#pick-snooze'); await wait(); ok(/Back tomorrow/.test(await p.innerText('#pick-backdrop')), 'after midnight: tomorrow'); await pick('3 hours');
  ok(!(await any('a').count()) && await any('b').isVisible() && /1 hidden for now/.test(await p.innerText('#task-output')), 'also in a list without groups'); await p.click('.snooze-line'); await wait(); ok(await any('a').isVisible(), 'Show there');
  await p.evaluate(() => { window.TreeFlowApp.getState().groupByPrimary = 'timeline'; window.TreeFlowApp.render(); }); await wait(); await hide('b'); ok(await groups.first().isVisible() && /Today/.test(await groups.first().innerText()) && /2 hidden for now/.test(await groups.first().innerText()), 'the group stays, so they can be found');
  ok(!errs.length, 'no errors ' + errs.join()); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
