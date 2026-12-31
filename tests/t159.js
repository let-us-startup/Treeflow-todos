// Inside a task: subtasks start folded, drag to reorder in the tree, empty Priority box left out. The Task created box
// reorders too. The sheet closes by pulling it down. Android's back button: closes, goes up, then asks again.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (dev) => {
    const p = await (await b.newContext({ ...dev, colorScheme: 'dark' })).newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0;
      const T = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n }, x);
      s.tasks = [T('Top'), T('s1', { parentId: 'Top' }), T('s2', { parentId: 'Top' }), T('s3', { parentId: 'Top' }), T('k1', { parentId: 's1' }), T('g1', { parentId: 'k1' }), T('k2', { parentId: 's2' }), T('star', { prioRank: 1 })];
      s.views.forEach(v => { if (v.id === 'view-timeline') v.showPriority = true; }); s.showPriority = true;
      localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(250); return p;
  };
  let p = await start(devices['iPhone 13']);
  const rows = () => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent && !x.closest('#prio-lane')).map(x => x.dataset.taskId).join());
  const enter = async (id) => { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; window.TreeFlowApp.render(); }); await p.tap('#mode-execute'); await p.waitForTimeout(150); await p.locator('#views-bar .view-chip', { hasText: 'Timeline' }).first().tap(); await p.waitForTimeout(150);
    await p.evaluate(() => document.querySelectorAll('.group-header').forEach(() => {})); await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await p.waitForTimeout(200); };
  const drag = (from, to, where) => p.evaluate(async ([from, to, where]) => {
    const get = (i) => [...document.querySelectorAll('#task-output .task-row')].find(r => r.offsetParent && r.dataset.taskId === i), row = get(from), a = row.getBoundingClientRect(), c = get(to).getBoundingClientRect(), y = where === 'before' ? c.top + 3 : c.top + c.height / 2;
    const ev = (k, x, y) => row.dispatchEvent(new PointerEvent(k, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
    ev('pointerdown', a.left + 150, a.top + 10); await new Promise(r => setTimeout(r, 480)); ev('pointermove', a.left + 150, y); const hint = (document.querySelector('.plan-drag-hint') || {}).textContent; ev('pointerup', a.left + 150, y); await new Promise(r => setTimeout(r, 250)); return hint; }, [from, to, where]);
  await p.tap('#mode-plan'); await p.waitForTimeout(150); ok(await rows() === 'Top,s1,k1,g1,s2,k2,s3,star', 'Plan: open as before: ' + await rows());
  await enter('Top');
  ok(await rows() === 's1,s2,s3', 'inside a task: only the first level: ' + await rows());
  ok(!(await p.$('#prio-lane')), 'no priority task in it: no Priority box');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/inside-folded.png') });
  await p.locator('.task-row[data-task-id="s1"] .expand-btn').tap(); await p.waitForTimeout(150); ok(await rows() === 's1,k1,s2,s3', 'opening one: its own subtasks stay folded');
  await enter('Top'); ok(await rows() === 's1,k1,s2,s3', 'what you opened stays open');
  ok(/^Expand all/.test(await p.textContent('#btn-expand-collapse-all')), 'the button says Expand all'); await p.tap('#btn-list-more'); await p.tap('#btn-expand-collapse-all'); await p.waitForTimeout(150);
  ok(await rows() === 's1,k1,g1,s2,k2,s3' && /^Collapse all/.test(await p.textContent('#btn-expand-collapse-all')), 'Expand all opens everything'); await p.tap('#btn-list-more'); await p.tap('#btn-expand-collapse-all'); await p.waitForTimeout(150); ok(await rows() === 's1,s2,s3', 'Collapse all folds it');
  let h = await drag('s3', 's1', 'before'); ok(/Above/.test(h || '') && await rows() === 's3,s1,s2', 'hold and drag reorders inside a task: ' + h + ' ' + await rows());
  h = await drag('s2', 's3', 'nest'); ok(/Into/.test(h || '') && await rows() === 's3,s2,s1', 'dropped on a task: its subtask, shown: ' + await rows());
  await p.evaluate(() => { window.TreeFlowApp.getState().tasks.find(t => t.id === 'k1').prioRank = 2; window.TreeFlowApp.render(); }); await p.waitForTimeout(150); ok(await p.locator('#prio-lane .task-row').count() === 1, 'a priority task in it: the box is back');
  await enter(null); ok(await p.isVisible('#prio-lane'), 'main list: the box as before');
  await p.tap('#mode-plan'); await p.waitForTimeout(150); ok((await rows()).startsWith('Top,s3,s2,k2,s1,k1,g1'), 'Plan still shows all');

  // Pull the sheet down
  const cdp = await p.context().newCDPSession(p), pull = async (dy, step, hold) => {
    const r = await p.locator('#sheet-grab').boundingBox(), x = r.x + 60, y = r.y + 12; const t = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await t('touchStart', y); for (let d = step; d <= dy; d += step) { await t('touchMove', y + d); await p.waitForTimeout(hold); } const mid = await p.$eval('#task-sheet', e => e.style.transform); await p.waitForTimeout(hold > 20 ? 150 : 0); await t('touchMove', y + dy); await t('touchEnd'); await p.waitForTimeout(350); return mid; };
  const open = () => p.$eval('#task-sheet', e => e.classList.contains('open')); const add = async () => { await p.tap('#fab-add-task'); await p.waitForTimeout(350); };
  await add(); await p.fill('#task-title-input', 'half typed'); const mid = await pull(60, 10, 30); ok(/, \d+px\)/.test(mid) && await open() && !(await p.$eval('#task-sheet', e => e.style.transform)), 'short pull: follows, then springs back ' + mid);
  await pull(240, 20, 25); ok(!(await open()), 'a long pull closes it'); await add(); ok(await p.inputValue('#task-title-input') === 'half typed', 'what was typed is kept');
  await pull(90, 30, 4); ok(!(await open()), 'a quick flick closes it'); await p.waitForTimeout(900); await add(); await p.tap('#sheet-grab'); await p.waitForTimeout(300); ok(!(await open()), 'a tap on it still does');

  // The box after Create
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = 'k2'; window.TreeFlowApp.render(); }); await add();
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.push({ id: 'b1', title: 'b1', parentId: 'k2', completed: false, tagIds: [], createdAt: 99, updatedAt: 1, order: 99 }); s.focusedTaskId = 'star'; window.TreeFlowApp.render(); });
  await p.fill('#task-title-input', 'fresh'); await p.tap('#btn-save-task'); await p.waitForTimeout(700);
  const box = await p.isVisible('.tbx-frame'); ok(box, 'Task created box');
  if (box) { // the new task (last) above the one before it
    await p.screenshot({ path: path.resolve(__dirname, '../screenshots/box-reorder.png') });
    const ids = (await rows()).split(','), last = ids[ids.length - 1], prev = ids[ids.length - 2];
    if (prev) { h = await drag(last, prev, 'before'); const now = (await rows()).split(','); ok(/Above/.test(h || '') && now.indexOf(last) < now.indexOf(prev), 'reorder in the box: ' + h + ' ' + ids + ' -> ' + now); } else ok(false, 'rows in the box ' + ids);
    await p.tap('.tbx-close'); }

  // Android back
  p = await start(devices['Pixel 5']); const toast = () => p.$eval('#toast', e => e.classList.contains('show') ? e.textContent : ''), back = async () => { await p.goBack({ timeout: 1500 }).catch(() => {}); await p.waitForTimeout(200); }, focus = () => p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId);
  await p.tap('#mode-plan'); await p.waitForTimeout(150); await p.locator('.task-row[data-task-id="Top"] .task-title-btn').tap(); await p.waitForTimeout(150); await p.locator('.task-row[data-task-id="s1"] .task-title-btn').first().tap(); await p.waitForTimeout(200);
  await p.tap('#fab-add-task'); await p.waitForTimeout(350);
  await back(); ok(!(await open()) && await focus() === 's1', 'back closes the sheet'); await back(); ok(await focus() === 'Top', 'then goes up a level'); await back(); ok(!(await focus()) && !(await toast()), 'and up to the list');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(250); await back(); ok(!(await p.isVisible('#filter-drawer')), 'closes a dialog');
  await back(); ok(await toast() === 'Press back again to exit' && await p.evaluate(() => !(history.state && history.state.tfBack)), 'main screen: asks, and the next back is the phone\'s own'); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/back-again.png') });
  await p.waitForTimeout(2300); await back(); ok(await toast() === 'Press back again to exit', 'after 2 seconds it asks again');
  await back(); ok(!/index\.html/.test(p.url()), 'pressed twice: leaves ' + p.url());
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
