// Every task card says its status, also Open and Closed; a tap changes it. Not repeated in a list that is grouped by status.
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  await Promise.all([['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }], ['small', { ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 360, height: 640 } }], ['computer', { viewport: { width: 1280, height: 800 } }]].map(async ([name, opt]) => {
    const c = await b.newContext(opt), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
    await p.goto('http://localhost:9/?demo=1');
    await p.evaluate(() => {
      const s = window.TreeFlowApp.getState(), n = Date.now(), day = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString('en-CA'); };
      const T = (id, x) => ({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, ...x });
      s.statusList = [{ id: 'open', name: 'Open', color: '#94a3b8' }, { id: 'talk', name: 'To be discussed', color: '#f59e0b' }, { id: 'review', name: 'In review', color: '#8b5cf6', done: true }, { id: 'closed', name: 'Closed', color: '#10b981', done: true }];
      s.tasks = [T('open', { dueDate: day(0), estimateMinutes: 30 }), T('talk', { status: 'talk' }), T('kid', { parentId: 'talk' }), T('review', { status: 'review' }), T('shut', { completed: true, completedAt: n }), T('rest', { startDate: day(-1), dueDate: day(3), dayDone: { _: n } }), T('fol', { isFolder: true })];
      s.showCompleted = true; s.collapsedTaskIds = {}; localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
    });
    await p.reload(); await p.waitForTimeout(300);
    const chip = (id) => p.locator(`#task-output .task-row[data-task-id="${id}"] .status-chip`).first(), says = (id) => chip(id).textContent(), set = (x) => p.evaluate((x) => { Object.assign(window.TreeFlowApp.getState(), x); window.TreeFlowApp.render(); }, x);
    await set({ showCompleted: true });
    const all = (await Promise.all(['open', 'talk', 'kid', 'review', 'shut'].map(says))).join('|');
    ok(all === 'Open|To be discussed|Open|In review|Closed', name + ': each says its status: ' + all);
    const rest = await p.locator('#task-output .task-row[data-task-id="rest"]').first().innerText();
    ok(/Done today/.test(rest) && !/Open|Closed/.test(rest), name + ': done for today is said once');
    ok(await p.locator('#task-output .task-row[data-task-id="fol"] .status-chip').count() === 0, name + ': not on a folder');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': it fits');
    await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t262-${name}.png`) });
    await chip('open').click(); await p.click('#pick-backdrop .pick-item:has(.pick-name:text-is("To be discussed"))'); await p.waitForTimeout(200);
    ok(await says('open') === 'To be discussed', name + ': a tap changes it');
    await set({ focusedTaskId: 'kid' }); ok(await p.textContent('.focused-root-chips .status-chip') === 'Open', name + ': on the opened task too');
    await set({ focusedTaskId: 'rest' }); ok(await p.textContent('.focused-root-chips .status-chip') === 'Done for today', name + ': opened: Done for today'); await set({ focusedTaskId: null });
    await p.click('#mode-execute'); await set({ groupByPrimary: 'status', groupBySecondary: 'none', collapsedGroupKeys: { 'status::talk': false }, dueFilter: [] });
    ok(await p.$$eval('#task-output .group-section.by-status .status-chip', e => e.length > 0 && e.every(x => !x.getClientRects().length)), name + ': grouped by status: only the group says it');
    await set({ groupByPrimary: 'due' }); ok(await p.locator('#task-output .group-section .status-chip').first().evaluate(x => getComputedStyle(x).display !== 'none'), name + ': other groups: on the card');
    await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t262-${name}-groups.png`) }); await c.close();
  }));
  ok(!errs.length, 'no page errors ' + errs); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
