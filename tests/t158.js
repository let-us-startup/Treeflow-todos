// The Priority box is hidden until a sub view turns it on in Filters & Grouping; each view has its own setting.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (opts) => {
    const p = await (await b.newContext({ colorScheme: 'dark', ...opts })).newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(), today = new Date().toLocaleDateString('en-CA'); s.promptTimeTag = false; let n = 0;
      const T = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, dueDate: today }, x);
      s.tasks = [T('top'), T('star', { parentId: 'top', prioRank: 1, estimateMin: 5 }), T('other', { prioRank: 2 })];
      localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(250); await p.click('#mode-execute'); await p.waitForTimeout(200); return p;
  };
  const p = await start({ ...devices['iPhone 13'] });
  const lane = () => p.locator('#prio-lane').count(), view = async (n) => { await p.locator('#views-bar .view-chip', { hasText: n }).first().tap(); await p.waitForTimeout(200); };
  const drawer = async (on) => { if (await p.isVisible('#filter-drawer') !== on) { await p.tap(on ? '#btn-toggle-drawer' : '#btn-close-drawer'); await p.waitForTimeout(250); } };
  for (const v of ['Timeline', 'By Time', 'Deadlines']) { await view(v); ok(await lane() === 0, v + ': hidden to begin with'); }
  ok(await p.locator('.task-row[data-task-id="star"] .prio-badge').count() > 0, 'the task keeps its Do now chip');
  await view('Timeline'); await drawer(true);
  ok(await p.isVisible('#chk-show-priority') && !(await p.isChecked('#chk-show-priority')), 'Filters & Grouping has Show Priority box, off');
  await p.locator('#chk-show-priority').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/show-priority-option.png') });
  await p.tap('#row-show-priority'); await p.waitForTimeout(200); ok(await lane() === 1, 'turned on: the box shows at once');
  ok(await p.isVisible('#btn-drawer-update-view') && await p.isEnabled('#btn-drawer-update-view'), 'and the view can be updated');
  await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(200); await drawer(false);
  await view('Deadlines'); ok(await lane() === 0, 'another view keeps its own'); await view('Timeline'); ok(await lane() === 1, 'this one shows it');
  await p.reload(); await p.waitForTimeout(300); ok(await lane() === 1, 'also after a reload');
  await p.locator('#task-output > .group-section .task-row[data-task-id="top"] .task-title-btn').first().tap(); await p.waitForTimeout(250); ok(await lane() === 1, 'inside a task from it: shown'); await p.tap('#btn-focus-back'); await p.waitForTimeout(200);
  await view('Deadlines'); await p.locator('.task-row[data-task-id="top"] .task-title-btn').first().tap(); await p.waitForTimeout(250); ok(await lane() === 0, 'inside a task from a view without it: hidden'); await p.tap('#btn-focus-back'); await p.waitForTimeout(200);
  await p.locator('.task-row[data-task-id="star"] [data-prio-jump]').first().tap(); await p.waitForTimeout(400);
  ok(await lane() === 1 && await p.evaluate(() => window.TreeFlowApp.getState().activeViewId) === 'view-timeline', 'Do now opens the view with the box');
  await drawer(true); await p.tap('#row-show-priority'); await p.waitForTimeout(150); ok(await lane() === 0, 'turned off again'); await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(200); await drawer(false);
  await view('Deadlines'); await p.locator('.task-row[data-task-id="star"] [data-prio-jump]').first().tap(); await p.waitForTimeout(400);
  ok(await lane() === 1 && /deadline/i.test(await p.textContent('#views-bar .view-chip.active')), 'no view has it: Do now shows it right here'); await view('Timeline'); await view('Deadlines'); ok(await lane() === 0, 'until you switch views');
  await p.tap('#mode-plan'); await p.waitForTimeout(200); await drawer(true); ok(!(await p.isVisible('#row-show-priority')), 'Plan has no such option');

  const d = await start({ viewport: { width: 1440, height: 900 } });
  ok(await d.$('.col-side #prio-lane') === null && await d.$('.col-side [data-group-id="goals"]') !== null && await d.isVisible('#btn-add-view-group'), 'desktop: Goals in the left column');
  await d.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks[0].isGoal = true; window.TreeFlowApp.render(); }); await d.waitForTimeout(150);
  ok(await d.isVisible('.col-side [data-group-id="goals"]') && !(await d.$('#prio-lane')), 'desktop: with a goal, Goals is on the left by itself');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
