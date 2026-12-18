// Going into a task and back keeps the scroll position of the level you came from (Back, path, breadcrumb).
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); s.tasks = [];
    for (let i = 1; i <= 30; i++) {
      s.tasks.push({ id: 'p' + i, title: 'Project ' + i, parentId: null, completed: false, tagIds: [], createdAt: i, updatedAt: i });
      for (let j = 1; j <= 12; j++) s.tasks.push({ id: `p${i}s${j}`, title: `Step ${i}.${j}`, parentId: 'p' + i, completed: false, tagIds: [], createdAt: 1000 + i * 20 + j, updatedAt: 1 });
    }
    s.tasks.push({ id: 'deep', title: 'Deep detail', parentId: 'p20s10', completed: false, tagIds: [], createdAt: 5000, updatedAt: 1 });
    s.collapsedTaskIds = Object.fromEntries(s.tasks.filter(t => !t.parentId).map(t => [t.id, true]));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(250);
  const y = () => p.evaluate(() => Math.round(window.scrollY));
  const open = async (title) => { await p.locator(`#task-output .task-title-btn:text-is("${title}")`).first().scrollIntoViewIfNeeded(); await p.tap(`#task-output .task-title-btn:text-is("${title}")`); await p.waitForTimeout(350); };
  // scroll the root down to Project 20
  await p.locator('#task-output .task-title-btn:text-is("Project 20")').scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 120)); await p.waitForTimeout(200);
  const rootY = await y();
  ok(rootY > 1500, 'scrolled down the top level: ' + rootY);
  await open('Project 20');
  ok(await y() < 50, 'a new task opens at its top: ' + await y());
  await p.locator('#task-output .task-title-btn:text-is("Step 20.10")').scrollIntoViewIfNeeded(); await p.waitForTimeout(150);
  const midY = await y();
  ok(midY > 300, 'scrolled inside Project 20: ' + midY);
  await open('Step 20.10');
  ok((await p.$$eval('#task-output .task-title-btn', e => e.map(x => x.textContent.trim()))).includes('Deep detail'), 'inside the nested task');
  await p.tap('#btn-focus-back'); await p.waitForTimeout(350);
  ok(Math.abs(await y() - midY) < 5, `back to Project 20 at the same spot: ${await y()} vs ${midY}`);
  await p.tap('#btn-focus-back'); await p.waitForTimeout(350);
  ok(Math.abs(await y() - rootY) < 5, `back to the top level at the same spot: ${await y()} vs ${rootY}`);
  // breadcrumb jump back up two levels
  await open('Project 20'); await open('Step 20.10');
  const crumb = p.locator('#breadcrumbs button, #breadcrumbs a').first();
  if (await crumb.count()) {
    await crumb.tap(); await p.waitForTimeout(350);
    const at = await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId);
    console.log('breadcrumb went to', at || 'top level');
    if (!at) ok(Math.abs(await y() - rootY) < 5, `breadcrumb to top level keeps its spot: ${await y()} vs ${rootY}`);
  }
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
