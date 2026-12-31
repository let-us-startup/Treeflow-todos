// On a card the status is always the first chip: before Do now, #2 and the repeat chip.
const { chromium, devices } = require('./with-priority');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 852 }, colorScheme: 'dark' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(), today = new Date().toLocaleDateString('en-CA'); s.promptTimeTag = false; let n = 0;
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, dueDate: today, estimateMin: 30 }, x);
    s.tasks = [T('a', 'Points animation repeats', { status: 'planning', prioRank: 1 }), T('b', 'Second', { status: 'planning', prioRank: 2 }), T('c', 'Every day', { status: 'planning', repeatDays: [0, 1, 2, 3, 4, 5, 6] }), T('d', 'Open one', { prioRank: 3 })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const chips = (id, root = '#task-output') => p.$$eval(`${root} .task-row[data-task-id="${id}"]`, r => [...r[r.length - 1].querySelectorAll('.task-meta-line .mini-badge')].map(x => x.textContent.trim()));
  await p.tap('#mode-execute'); await p.waitForTimeout(250);
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/status-first.png') });
  for (const where of ['Execute', 'Plan']) {
    if (where === 'Plan') { await p.tap('#mode-plan'); await p.waitForTimeout(250); }
    const a = await chips('a'), r = await chips('b'), c = await chips('c'), d = await chips('d');
    ok(a[0] === 'Planning' && /Do now/.test(a[1]) && /^Due/.test(a[2]) && a.filter(x => x === 'Planning').length === 1, where + ': before Do now: ' + a.join(' | '));
    ok(r[0] === 'Planning' && /#2/.test(r[1]), where + ': before #2: ' + r.join(' | '));
    ok(c[0] === 'Planning' && /↻/.test(c[1]), where + ': before repeat: ' + c.join(' | '));
    ok(/^Open/.test(d[0]) && /#3/.test(d[1]), where + ': an open task says Open first: ' + d.join(' | '));
  }
  await p.tap('#mode-execute'); await p.waitForTimeout(250); const l = await chips('a', '#prio-lane'); ok(l[0] === 'Planning' && /Do now/.test(l[1]), 'in Priority: ' + l.join(' | '));
  await p.locator('#prio-lane .task-row[data-task-id="a"] [data-quick="status"]').tap(); await p.waitForTimeout(250); ok(await p.locator('.modal-backdrop.open, .prio-menu').count() > 0, 'tapping it still opens the statuses');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
