// After Create: the new task and "+ Add Task" are both in full view, with the box open or not, while "Add time? Add due?" shows.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(), errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (o, kids) => { const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark', ...o })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate((kids) => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = true; let n = 0; const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n });
      s.tasks = [T('app', 'Treeflow features', null), T('oth', 'Other', null), ...Array.from({ length: kids }, (_, i) => T('k' + i, 'Feature number ' + (i + 1), 'app'))]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }, kids);
    await p.reload(); await p.waitForTimeout(300); return p; };
  const add = async (p, name) => { await p.click('#fab-add-task'); await p.waitForTimeout(350); await p.fill('#task-title-input', name); await p.waitForTimeout(250); await p.click('#btn-save-task'); await p.waitForTimeout(600); };
  const look = (p, name) => p.evaluate((name) => { const q = (s) => document.querySelector(s), r = [...document.querySelectorAll('#task-output .task-title-btn')].find(e => e.textContent.trim() === name && e.offsetParent).closest('.task-row').getBoundingClientRect(), a = q('#fab-add-task').getBoundingClientRect(), f = q('.tbx-frame') && q('.tbx-frame').getBoundingClientRect(), t = q('#time-snackbar').getBoundingClientRect();
    const free = (x, y, sel) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest(sel)); };
    return { row: free(r.left + 60, r.top + 4, '.task-row') && free(r.left + 60, r.bottom - 4, '.task-row') && r.bottom <= t.top, add: free(a.left + 20, a.top + 4, '#fab-add-task') && free(a.right - 20, a.bottom - 4, '#fab-add-task'), apart: !f || f.bottom <= a.top, ask: q('#time-snackbar').classList.contains('show'), box: !!f, ends: [Math.round(r.bottom), Math.round(t.top)] }; }, name);
  const good = (x, box) => x.row && x.add && x.apart && x.ask && x.box === box;
  for (const [n, o] of [['phone', {}], ['small', { viewport: { width: 320, height: 568 } }], ['desk', { viewport: { width: 1440, height: 900 }, isMobile: false }]]) for (const kids of [14, 0]) {
    const p = await start(o, kids);
    await p.evaluate(() => localStorage.setItem('treeflow_last_picks', JSON.stringify({ place: 'app' })));
    await add(p, 'Fresh one'); let x = await look(p, 'Fresh one'); ok(good(x, true), `${n}, ${kids} before it, box: ` + JSON.stringify(x)); await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t184-${n}-${kids}.png`) });
    await add(p, 'Right after'); x = await look(p, 'Right after'); ok(good(x, true), 'the next one, straight from the box: ' + JSON.stringify(x)); ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Right after').parentId) === 'app', 'in the same place');
    // The room under the list goes without a jump
    if (kids) { const y = await p.evaluate(() => { document.querySelector('.ts-dismiss').click(); return window.scrollY; }); await p.waitForTimeout(250); ok(Math.abs(await p.evaluate(() => window.scrollY) - y) < 2, 'closing the question moves nothing'); }
    await p.click('.tbx-close'); await p.waitForTimeout(250); ok(await p.evaluate(() => !document.documentElement.style.getPropertyValue('--ask-room')) && !(await p.isVisible('.tbx-frame')), 'closed, nothing left over');
    // On the parent's own page there is no box
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = 'app'; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
    await add(p, 'On the page'); x = await look(p, 'On the page'); ok(good(x, false), 'on the page itself: ' + JSON.stringify(x));
    await p.close();
  }
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
