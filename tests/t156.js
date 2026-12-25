// Sort Tasks: priority, start date, estimate both ways, status, newest and oldest; empty values last; also in a tree and in added groups.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); s.promptTimeTag = false;
    const T = (id, n, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n }, x);
    s.tasks = [
      T('none', 1000, {}),
      T('big', 2000, { estimateMin: 120, startDate: '2026-03-02', status: 'planning' }),
      T('small', 3000, { estimateMin: 5, prioRank: 2, dueDate: '2026-02-01' }),
      T('parent', 4000, { estimateMin: 500, prioRank: 1, startDate: '2026-01-05' }),
      T('k-long', 5000, { parentId: 'parent', estimateMin: 25 }), T('k-short', 6000, { parentId: 'parent', estimateMin: 10 }),
      T('tie', 1500, { estimateMin: 120, updatedAt: 90000000 })
    ];
    s.views.push({ id: 'v1', name: 'VS', builtin: false, groupByPrimary: 'none', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: false, flatView: false, selectedTagIds: [], dueFilter: [], hiddenGroups: [] });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(250);
  await p.tap('#mode-execute'); await p.locator('#views-bar .view-chip', { hasText: 'VS' }).tap(); await p.waitForTimeout(200);
  const rows = (root = '#task-output > .task-list') => p.$$eval(root + ' .task-row', e => e.map(x => x.dataset.taskId).join(' '));
  const sort = async (v) => { await p.evaluate(v => { const e = document.getElementById('sort-by'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, v); await p.waitForTimeout(120); return rows(); };
  ok((await p.$$eval('#sort-by option', e => e.map(x => x.textContent).join('|'))) === 'Manual Order|Priority|Due Date (Earliest)|Start Date (Earliest)|Estimate (Shortest)|Estimate (Longest)|Status|Most Recent|Newest Created|Oldest Created|Title (A–Z)', 'the list');
  for (const [v, want, why] of [
    ['manual', 'none tie big small parent k-long k-short', 'your order'],
    ['priority', 'parent k-long k-short small none tie big', 'Do now, #2, then the rest'],
    ['dueAsc', 'small none tie big parent k-long k-short', 'no due date last'],
    ['startAsc', 'parent k-long k-short big none tie small', 'no start date last'],
    ['estAsc', 'small parent k-short k-long tie big none', 'a parent by its subtasks (35m, not its guess), subtasks sorted too, no estimate last'],
    ['estDesc', 'tie big parent k-long k-short small none', 'longest first, no estimate still last'],
    ['status', 'none tie small parent k-long k-short big', 'in the order of the status list'],
    ['newest', 'parent k-short k-long small big tie none', 'newest'],
    ['oldest', 'none tie big small parent k-long k-short', 'oldest'],
    ['titleAsc', 'big none parent k-long k-short small tie', 'by name']]) { const got = await sort(v); ok(got === want, `${v}: ${why}: ${got}`); }
  const rec = await sort('recent'); ok(rec.startsWith('tie ') && rec.endsWith(' none'), 'most recent: last changed first: ' + rec);
  // Inside groups, and after a reload
  await sort('estAsc'); await p.evaluate(() => { const e = document.getElementById('group-by-primary'); e.value = 'due'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(200);
  const g = await p.$$eval('#task-output > .group-section:not(.extra-group)', e => e.map(x => [...x.querySelectorAll('.task-row')].map(r => r.dataset.taskId).join(' ')));
  ok(g.some(x => /tie big none$/.test(x)), 'inside a group too: ' + JSON.stringify(g));
  await p.reload(); await p.waitForTimeout(250); ok(await p.evaluate(() => document.getElementById('sort-by').value) === 'estAsc', 'kept after a reload');
  // A group added with Add group
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(), v = s.views.find(x => x.id === 'v1'); s.activeViewId = 'v1'; v.extraGroups = [{ id: 'x1', name: 'Extra', groupByPrimary: 'none', sortBy: 'estDesc', dueFilter: [], statusFilter: [], selectedTagIds: [] }]; window.TreeFlowApp.render(); }); await p.waitForTimeout(200);
  const x = await rows('[data-group-id="x1"]'); ok(/^tie big/.test(x) && / none$/.test(x), 'an added group sorts by it: ' + x);
  await p.tap('#btn-add-view-group'); await p.waitForTimeout(200); ok(await p.locator('#xg-sort option').count() === 11, 'and its dialog has the same list');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
