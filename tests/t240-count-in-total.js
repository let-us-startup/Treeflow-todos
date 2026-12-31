// The total beside the member picker, and "Count in the total" in every group's ⋯ menu.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(), errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); }, wait = (ms = 200) => p.waitForTimeout(ms);
  const say = async () => { const off = (await p.getAttribute('#view-total-set', 'aria-label')).match(/\d+ not counted/); return /* the total of all days */ (await p.evaluate(() => { const t = [...document.querySelectorAll('#view-total .view-total-n')].pop().textContent.replace(/\s+/g, ' ').replace(/^[^:]*: |🔒| left$/g, '').trim(); return t + (/·/.test(t) ? ' left' : ''); })) + (off ? ' ' + off[0] : ''); }, shot = (n) => p.screenshot({ path: path.resolve(__dirname, `../screenshots/t240-${n}.png`) });
  const chip = async (n) => { await p.tap('#mode-execute'); await wait(); await p.locator('#views-bar .view-chip', { hasText: n }).first().tap(); await wait(300); };
  const set = async (l, x = {}) => { await p.evaluate(([l, x]) => { const s = window.TreeFlowApp.getState(); let n = 0; s.promptTimeTag = false; s.views.forEach(v => { if (v.id === 'v1') { v.groupOpts = []; v.extraGroups = x.extra || []; } }); s.groupOpts = []; s.tasks = l.map(t => ({ title: t.id, parentId: null, completed: false, tagIds: [], createdAt: ++n, order: n, estimateMin: 60, ...t })); window.TreeFlowApp.render(); }, [l, x]); await wait(); };
  const menu = async (n) => { await p.locator('#task-output .group-header').filter({ hasText: n }).first().locator('.group-menu-btn').tap(); await wait(); };
  const sw = async () => { await p.locator('#pick-backdrop .group-switch:has([data-opt="total"])').tap(); await wait(); }, shut = async () => { await p.tap('#pick-backdrop .icon-btn'); await wait(); };
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.views.push({ id: 'v1', name: 'Mine', builtin: false, groupByPrimary: 'timeline', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: true, flatView: false, selectedTagIds: [], dueFilter: [], hiddenGroups: [] }); window.TreeFlowApp.render(); });
  await chip('Mine');
  const list = [{ id: 'a', dueDate: day(0) }, { id: 'b', dueDate: day(0), isGoal: true }, { id: 'c', dueDate: day(1) }, { id: 'g', isGoal: true }];
  await set(list.slice(0, 3)); ok(await say() === '3 tasks · 3h left', 'a goal that is in Today is counted once, there; nothing is said to be missing: ' + await say());

  // Any group can be left out, and says so
  await menu('Tomorrow'); await sw(); await shut(); ok(await say() === '2 tasks · 2h left 1 not counted', 'left out: ' + await say()); await shot('left-out');
  ok(!/not counted/.test(await p.innerText('.context-toolbar')) && await p.locator('#view-total-set.on').count() === 1 && !(await p.locator('#view-total-set .only-me').count()), 'on screen only the total and a coloured icon; without a team no lock');
  await p.tap('#mode-plan'); await wait(); ok(!(await p.isVisible('#view-total')), 'not in Plan'); await chip('Timeline'); ok(!/not counted/.test(await say()), 'other views keep their own'); await chip('Mine');
  await p.reload(); await wait(300); await chip('Mine'); ok(/^2 tasks · 2h left 1 not/.test(await say()), 'kept with the view');
  // Tap the total: every group in one place, and back again
  await p.tap('#view-total-set'); await wait(); await shot('list'); const rows = await p.$$eval('#pick-backdrop .group-switch', e => e.map(x => x.querySelector('.pick-name').textContent.trim() + ':' + x.querySelector('input').checked).join());
  ok(rows === '🎯 Goals:false,Today:true,Tomorrow:false', 'the groups and what counts: ' + rows);
  await p.locator('#pick-backdrop .group-switch', { hasText: 'Tomorrow' }).tap(); await wait(); ok(/Today: 2 tasks · 2h left\. All days: 3 tasks · 3h left/.test(await p.innerText('.view-total-sum')), 'the sum follows'); await shut(); ok(await say() === '3 tasks · 3h left', 'counted again');

  // Goals: left out at first, can be counted; a goal in Today isn't lost with it
  await set(list); await menu('No date'); await sw(); await shut(); ok(await say() === '3 tasks · 3h left 1 not counted', 'a goal with no date, its group left out: ' + await say());
  await menu('Goals'); await sw(); await shut(); ok(await say() === '4 tasks · 4h left', 'Goals counted: b once, g too: ' + await say());
  await menu('Today'); await sw(); await shut(); ok(await say() === '3 tasks · 3h left 1 not counted', 'b still counts, through Goals: ' + await say());
  // A group you added
  await set(list.slice(0, 3).concat({ id: 'x' }), { extra: [{ id: 'g1', name: 'Extra', groupByPrimary: 'none', sortBy: 'manual', dueFilter: ['none'], statusFilter: [], selectedTagIds: [] }] });
  await menu('No date'); await sw(); await shut(); ok(await say() === '4 tasks · 4h left', 'an added group counts'); await menu('Extra'); await sw(); await shut(); ok(await say() === '3 tasks · 3h left 1 not counted', 'and can be left out: ' + await say());
  await p.tap('#btn-toggle-drawer'); await wait(); await p.tap('#btn-drawer-save-view'); await wait(); await p.fill('#saveview-name', 'Copy'); await p.tap('#btn-saveview-confirm'); await wait(400); ok(/^3 tasks · 3h left 1 not/.test(await say()), 'a copy of the view keeps it: ' + await say()); await chip('Mine');
  // A task over several days: only the days of the groups that count
  await set([{ id: 'r', startDate: day(0), dueDate: day(3), estimateMin: 240 }]); ok(/· 4h left/.test(await say()), 'all days: ' + await say()); await menu('This Week'); await sw(); await shut(); ok(await say() === '1 task · 2h left', 'without the later ones: ' + await say());
  // Everything left out; searching; inside a task; a narrow phone
  await set(list.slice(0, 1)); await menu('Today'); await sw(); await shut(); ok(await say() === '0 tasks 1 not counted', 'all left out, still there to switch back: ' + await say());
  await set(list); await p.locator('.task-row[data-task-id="a"] .task-title-btn').first().tap(); await wait(400); ok(!(await p.isVisible('#view-total')), 'not inside a task'); await p.tap('#btn-focus-back'); await wait(300);
  await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => { const c = document.getElementById('person-filter-chip'); c.hidden = false; c.innerHTML = '<span class="pav none">👥</span><span class="person-chip-l">Someone with a long name</span><span class="caret">▾</span>'; }); await wait();
  const y = await p.evaluate(() => ['person-filter-chip', 'view-total', 'view-total-set', 'btn-done-toggle', 'btn-expand-collapse-all'].filter(i => document.getElementById(i).offsetWidth).map(i => { const el = document.getElementById(i), r = el.getBoundingClientRect(), end = Math.max(r.right, ...[...el.querySelectorAll('span')].map(e => e.getBoundingClientRect().right)); return [r.left, end, (r.top + r.bottom) / 2].map(Math.round); })); await shot('narrow');
  ok(Math.max(...y.map(r => r[2])) - Math.min(...y.map(r => r[2])) < 4 && y.length === 4 && y.every((r, i) => r[1] <= (i < 3 ? y[i + 1][0] : 320)), 'one row on a narrow phone: ' + JSON.stringify(y));
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
