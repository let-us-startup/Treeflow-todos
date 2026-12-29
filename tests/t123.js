// The total at the top ("61 tasks · 17h left") and its switch are gone, also where a view had it on; groups keep their own.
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
  const seen = () => p.isVisible('#task-count-pill');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showTotal = true; s.views.forEach(v => { v.showTotal = true; }); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  ok(!(await seen()), 'a view that had it on: no total');
  ok(/\d/.test(await p.textContent('#task-output .group-header .count-pill')), 'groups keep their count');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(!/total at the top/i.test(await p.innerText('body')) && await p.isVisible('#chk-show-completed'), 'no switch in Filters');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  for (const m of ['plan', 'recent', 'execute']) { await p.tap('#mode-' + m); await p.waitForTimeout(200); ok(!(await seen()), m + ': no total'); }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
