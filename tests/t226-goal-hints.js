// The Goals box is always in Execute: it suggests the big tasks as goals, or reminds you to pick one.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(), errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); }, wait = (ms = 200) => p.waitForTimeout(ms);
  const G = '.extra-group[data-group-id="goals"]', shot = (n) => p.screenshot({ path: path.resolve(__dirname, `../screenshots/t226-${n}.png`) });
  const set = async (l) => { await p.evaluate((l) => { const s = window.TreeFlowApp.getState(); let n = 0; s.promptTimeTag = false; s.focusedTaskId = null; s.collapsedGroupKeys = {}; s.tasks = l.map(x => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: ++n, order: n, ...x })); window.TreeFlowApp.render(); }, l); await wait(); };
  const kids = (id, n, due) => Array.from({ length: n }, (_, i) => ({ id: `${id}-${i}`, parentId: id, ...(due === undefined ? {} : { dueDate: day(due) }) }));
  const hints = () => p.$$eval(G + ' .goal-hint', e => e.map(x => x.dataset.hint).join()), goals = () => p.$$eval(G + ' .task-row', e => e.map(x => x.dataset.taskId).join()), text = () => p.innerText(G);
  const task = (id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id), id), hit = async (id, w) => { await p.locator(`${G} [data-hint="${id}"] ${w}`).scrollIntoViewIfNeeded(); await p.tap(`${G} [data-hint="${id}"] ${w}`); await wait(); };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); await p.tap('#mode-execute'); await wait();
  ok(await p.locator(G).count() === 1, 'the box is there without turning it on');

  // No goals yet: the big ones, open. Folders are skipped, small ones left out, and it works at any depth.
  await set([{ id: 'dir', isFolder: true }, { id: 'web', parentId: 'dir', dueDate: day(5) }, ...kids('web', 3, 0), { id: 'deep' }, { id: 'mid', parentId: 'deep' }, ...kids('mid', 3), { id: 'small' }, ...kids('small', 2, 0), { id: 'one', dueDate: day(0) }]);
  ok(await hints() === 'web,deep', 'suggested, work for today first: ' + await hints());
  ok(/No goals yet\. Are any of these/.test(await text()) && /0 of 3 done · 3 for today/.test(await text()), 'says so, with its progress'); await shot('none');
  await hit('web', '.goal-yes'); let t = await task('web');
  ok(t.isGoal && await goals() === 'web', 'a goal with one tap, and shown today though it is due later: ' + await goals());
  ok(/1 suggested goal\b/.test(await text()) && await hints() === '', 'the rest behind one closed line'); await shot('line');
  await p.tap('#toast a, #toast button, .toast button').catch(() => {}); await wait();
  ok(!(await task('web')).isGoal && await hints() === 'web,deep', 'Undo');
  await hit('web', '.goal-yes'); await p.tap(G + ' .goal-hint-line'); await wait(); await hit('deep', '.goal-no');
  ok((await task('deep')).notGoal && !/suggested/.test(await text()), '✕: not suggested again');

  // At most three; not those under or above a goal
  await set([1, 2, 3, 4, 5].flatMap(i => [{ id: 'g' + i }, ...kids('g' + i, 3)])); ok(await hints() === 'g1,g2,g3' && /2 more after these/.test(await text()), 'three at a time: ' + await hints());
  await set([{ id: 'top' }, { id: 'in', parentId: 'top', isGoal: true }, ...kids('in', 3), ...kids('top', 4)]); ok(!/suggested/.test(await text()), 'nothing above or under a goal');

  // Nothing to suggest: a low reminder, and picking any task or a new one
  await set([{ id: 'small', dueDate: day(0) }, ...kids('small', 2, 0), { id: 'one', dueDate: day(0) }]);
  ok(/No goals yet\. What do you want to achieve/.test(await text()) && (await p.locator(G).boundingBox()).height < 130, 'a low reminder'); await shot('ask');
  await p.tap(G + ' .goal-pick'); await wait(300); const names = await p.$$eval('#pick-backdrop .pick-name', e => e.map(x => x.textContent).join());
  ok(names === '＋ New goal,small,one', 'the top tasks: ' + names); await shot('pick');
  await p.locator('#pick-backdrop .pick-item', { hasText: 'small' }).tap(); await wait(); ok((await task('small')).isGoal && await goals() === 'small', 'picked');
  await set([{ id: 'one', dueDate: day(0) }]); await p.tap(G + ' .goal-pick'); await wait(300); await p.tap('#goal-pick-new'); await wait(300);
  await p.fill('#task-title-input', 'Big plan'); await p.tap('#btn-save-task'); await wait(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Big plan' && t.isGoal)), 'a new goal');

  // Waiting: only without work for today
  await set([{ id: 'w', isGoal: true, dueDate: day(9) }, ...kids('w', 1, 4)]); ok(/No goals for today/.test(await text()) && await goals() === '', 'a later goal without work for today still waits');
  // Turned off for a view
  await p.evaluate(() => { const c = document.getElementById('chk-show-goals'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(); ok(!(await p.locator(G).count()), 'Filters & Grouping turns it off');
  await p.tap('#mode-plan'); await wait(); ok(!(await p.locator(G).count()), 'not in Plan');
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
