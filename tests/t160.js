// The Goals box is off until a view turns it on. A–Z: one switch for Plan, the tree inside a task and the place picker.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (opts) => { const p = await (await b.newContext({ colorScheme: 'dark', ...opts })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n }, x);
      s.tasks = [T('Zoo'), T('Task 10', { parentId: 'Zoo' }), T('task 2', { parentId: 'Zoo' }), T('Alpha task', { parentId: 'Zoo' }), T('Bank'), T('goal', { isGoal: true, estimateMin: 8, dueDate: new Date().toLocaleDateString('en-CA') })]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(300); return p; };
  let p = await start(devices['iPhone 13']);
  // Goals
  const goals = () => p.locator('.extra-group[data-group-id="goals"]').count(), view = async (n) => { await p.locator('#views-bar .view-chip', { hasText: n }).first().tap(); await p.waitForTimeout(200); };
  await p.tap('#mode-execute'); await p.waitForTimeout(200); ok(!(await goals()) && await p.locator('#task-output .task-row[data-task-id="goal"]').count() > 0, 'Goals box hidden; the goal is still in the list'); ok(!(await p.isVisible('#btn-az')), 'no A–Z button in Execute');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(250); ok(!(await p.isChecked('#chk-show-goals')), 'option is off'); await p.locator('#row-show-goals').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/show-goals-option.png') });
  await p.tap('#row-show-goals'); await p.waitForTimeout(200); ok(await goals() === 1, 'on: shows at once'); await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(200); if (await p.isVisible('#btn-close-drawer')) await p.tap('#btn-close-drawer'); await p.waitForTimeout(200);
  await view('Deadlines'); ok(!(await goals()), 'another view keeps its own'); await view('Timeline'); ok(await goals() === 1, 'saved for this one'); await p.reload(); await p.waitForTimeout(300); ok(await goals() === 1, 'also after a reload');
  // A–Z
  const rows = () => p.$$eval('#task-output .task-row', e => e.filter(x => x.offsetParent).map(x => x.dataset.taskId).join());
  await p.tap('#mode-plan'); await p.waitForTimeout(200); const own = await rows(); ok(own === 'Zoo,Task 10,task 2,Alpha task,Bank,goal', 'Plan: your own order ' + own);
  await p.tap('#btn-az'); await p.waitForTimeout(200); const az = await rows(); ok(az === 'Bank,goal,Zoo,Alpha task,task 2,Task 10', 'A–Z at every level, 2 before 10: ' + az); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/az-plan.png') });
  const hold = (id) => p.evaluate(async (id) => { const r = document.querySelector(`#task-output .task-row[data-task-id="${id}"]`), q = r.getBoundingClientRect(), ev = (k) => r.dispatchEvent(new PointerEvent(k, { bubbles: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: q.left + 150, clientY: q.top + 8 })); ev('pointerdown'); await new Promise(f => setTimeout(f, 480)); ev('pointerup'); return document.getElementById('toast').textContent; }, id);
  ok(await hold('Bank') === 'A–Z order is on Turn off', 'holding says why it can\'t move'); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t160-turn-off.png') });
  await p.waitForTimeout(450); await p.tap('#toast .toast-undo'); await p.waitForTimeout(250); ok(await rows() === own && /Your own order/.test(await p.textContent('#toast')) && !(await p.isVisible('.toast-undo')), 'Turn off in the message: your own order'); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t160-turned-off.png') });
  await p.reload(); await p.waitForTimeout(300); ok(await rows() === own, 'and it stays off'); await hold('Bank'); ok(!/A–Z/.test(await p.textContent('#toast')), 'now it can be lifted'); await p.waitForTimeout(450);
  await p.tap('#btn-az'); await p.waitForTimeout(200); ok(await rows() === az, 'on again with the button');
  await p.reload(); await p.waitForTimeout(300); ok(await rows() === az, 'remembered');
  await p.tap('#fab-add-task'); await p.waitForTimeout(350); await p.tap('#loc-trigger'); await p.waitForTimeout(250);
  const places = () => p.$$eval('#loc-dd-list .loc-opt:not(.recent):not(.create):not(.add-row) .loc-opt-name', e => e.map(x => x.textContent.trim()).filter(x => x !== 'Top level').join());
  ok(await places() === 'Bank,goal,Zoo' && /on/.test(await p.getAttribute('#loc-dd-az', 'class')), 'place picker: the same order ' + await places()); await p.fill('#loc-dd-search', 'task'); await p.waitForTimeout(250); ok(/Alpha task,task 2,Task 10/.test(await places()), 'its search results too: ' + await places()); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/az-picker.png') });
  await p.tap('#loc-dd-az'); await p.waitForTimeout(250); ok(/Task 10,task 2,Alpha task/.test(await places()) && await p.isVisible('#loc-dd-search'), 'switched off here: ' + await places()); await p.keyboard.press('Escape'); await p.evaluate(() => { const c = document.querySelector('#task-sheet.open'); if (c) document.getElementById('sheet-grab').click(); }); await p.waitForTimeout(350);
  ok(await rows() === own, 'Plan too, back in your own order');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; document.getElementById('mode-execute').click(); s.focusedTaskId = 'Zoo'; window.TreeFlowApp.render(); }); await p.waitForTimeout(200); await p.tap('#btn-az'); await p.waitForTimeout(200); ok(await rows() === 'Alpha task,task 2,Task 10', 'inside a task as well');
  p = await start({ ...devices['iPhone 13'], viewport: { width: 320, height: 600 } }); await p.tap('#mode-plan'); await p.waitForTimeout(150); ok(await p.evaluate(() => { const t = ['btn-az', 'btn-done-toggle', 'btn-expand-collapse-all'].map(i => document.getElementById(i).getBoundingClientRect()); return t.every(r => Math.abs(r.top - t[0].top) < 3) && document.documentElement.scrollWidth <= innerWidth; }), 'small phone: buttons on one line');
  p = await start({ viewport: { width: 1440, height: 900 } }); await p.click('#mode-execute'); await p.waitForTimeout(200); ok(!(await p.$('.col-side')), 'desktop: no boxes, full width'); await p.click('#mode-plan'); await p.waitForTimeout(200); ok(await p.isVisible('#btn-az'), 'desktop: button there');
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
