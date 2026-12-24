// "Show total at the top": a per-view switch in Filters (Execute views only). Off by default; on, the pill
// counts only the groups on screen. Saved with the view.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, estimateMin: 60 }, x);
    s.tasks = [T('a', 'Due today', { dueDate: iso(0) }), T('b', 'Late one', { dueDate: iso(-2) }), T('c', 'Tomorrow job', { dueDate: iso(1) }),
      T('d', 'Far away', { dueDate: iso(30) }), T('e', 'Someday', {})];
    s.activeViewId = 'view-timeline';
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  const pill = async () => (await p.isVisible('#task-count-pill')) ? (await p.textContent('#task-count-pill')).trim() : '(hidden)';
  ok(await pill() === '(hidden)', 'Execute: no total by default');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(await p.isVisible('#chk-show-total'), 'switch shown in an Execute view');
  await p.check('#chk-show-total'); await p.waitForTimeout(200);
  ok(/^5 tasks · 5h left/.test(await pill()), 'on: all groups counted: ' + await pill());
  ok(await p.isEnabled('#btn-drawer-update-view'), 'Save is enabled (view changed)');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  // Hide everything but Overdue and Today
  const hide = async (label) => {
    await p.evaluate((label) => { const h = [...document.querySelectorAll('#task-output .group-header')].find(x => !x.closest('.group-body') && x.querySelector('.group-header-left').textContent.trim() === label); h.querySelector('.group-menu-btn').click(); }, label); await p.waitForTimeout(150);
    await p.tap('#pick-backdrop .pick-item:has-text("Hide this group")'); await p.waitForTimeout(200);
  };
  const groups = () => p.$$eval('#task-output .group-header .group-header-left', els => els.filter(e => !e.closest('.group-body')).map(e => e.textContent.trim()));
  for (const g of await groups()) if (!['Overdue', 'Today'].includes(g)) await hide(g);
  ok((await groups()).join() === 'Overdue,Today', 'only Overdue and Today: ' + (await groups()).join());
  ok(/^2 tasks · 2h left/.test(await pill()), 'total counts only the visible groups: ' + await pill());
  // Save into Timeline, then it survives a reload and a view switch
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(200);
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  await p.tap('#views-bar .view-chip:has-text("Deadlines")'); await p.waitForTimeout(200);
  ok(await pill() === '(hidden)', 'other views still hide it');
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  ok(/^2 tasks · 2h left/.test(await pill()), 'saved with Timeline: ' + await pill());
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/show-total.png') });
  // Plan and Recent: no total, no switch
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  ok(await pill() === '(hidden)', 'Plan: no total');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/no-total-plan.png'), clip: { x: 0, y: 0, width: 390, height: 420 } });
  await p.tap('#mode-recent'); await p.waitForTimeout(200);
  ok(await pill() === '(hidden)', 'Activity: no total');
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#chk-show-total')), 'no switch in Plan');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
