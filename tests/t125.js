// New task "In": Execute starts in the task you last opened or added into, exactly like Plan
// (from the Add button and from a group's "+").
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
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('w', 'Website', { dueDate: iso(0) }), T('k', 'Header', { parentId: 'w', dueDate: iso(0) }), T('o', 'Other', { dueDate: iso(0) }), T('l', 'Later', { dueDate: iso(1) })];
    s.activeViewId = 'view-timeline';
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  await p.evaluate(() => [...document.querySelectorAll('#views-bar .view-chip')].find(c => c.textContent.startsWith('Deadlines')).click()); await p.waitForTimeout(150);
  await p.evaluate(() => [...document.querySelectorAll('#views-bar .view-chip')].find(c => c.textContent.startsWith('Timeline')).click()); await p.waitForTimeout(250);
  const loc = () => p.textContent('#loc-trigger-text').then(t => t.replace(/^.*›/, '').trim());
  const closeSheet = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(250); };
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok((await loc()).trim() === 'Top level', 'nothing opened yet: Top level');
  await closeSheet();
  // Open Website, come back out
  await p.locator('#task-output .task-title-btn', { hasText: /^Website$/ }).first().tap(); await p.waitForTimeout(300);
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(/Website/.test(await loc()), 'Execute Add: starts in the last opened task: ' + await loc());
  await closeSheet();
  const plus = p.locator('#task-output .group-add-btn:not(.prio-add-btn)').first();
  if (await plus.count()) {
    await plus.tap(); await p.waitForTimeout(250);
    ok(/Website/.test(await loc()), "group's +: starts in the last opened task too: " + await loc());
    await closeSheet();
  } else ok(false, 'found a group + button');
  // Same in Plan
  await p.tap('#mode-plan'); await p.waitForTimeout(200);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(/Website/.test(await loc()), 'Plan Add: same: ' + await loc());
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
