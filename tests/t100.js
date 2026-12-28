// "Inside" picker in the task sheet: done tasks (and what's inside them) don't show, except the current place.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('a', 'Open project'), T('a1', 'Open step', { parentId: 'a' }), T('a2', 'Done step', { parentId: 'a', completed: true }),
      T('d', 'Done project', { completed: true }), T('d1', 'Inside done', { parentId: 'd' }), T('x', 'Child of done step', { parentId: 'a2' })];
    s.showCompleted = true;
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  const names = () => p.$$eval('#loc-dd-list .loc-opt-name', e => e.map(x => x.textContent.trim()));
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.tap('#loc-trigger'); await p.waitForTimeout(150);
  await p.fill('#loc-dd-search', 'o'); await p.waitForTimeout(150);
  let n = await names(); console.log('search:', n.join(' | '));
  ok(n.includes('Open project') && n.includes('Open step'), 'open tasks listed');
  ok(!n.includes('Done project') && !n.includes('Done step') && !n.includes('Inside done') && !n.includes('Child of done step'), 'done tasks and their insides hidden');
  await p.fill('#loc-dd-search', ''); await p.waitForTimeout(150);
  n = await names(); console.log('tree:', n.join(' | '));
  ok(!n.includes('Done project'), 'done task not in the tree');
  await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('#btn-close-modal, .sheet-close') && document.querySelector('#btn-close-modal, .sheet-close').click());
  // A task already inside a done task still shows its place
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('.task-node:has-text("Done project") .task-title-btn >> nth=0'); await p.waitForTimeout(300);
  await p.tap('#task-output .task-node:has-text("Inside done") .task-title-btn >> nth=0'); await p.waitForTimeout(300);
  const editBtn = p.locator('#focused-root-edit-btn');
  if (await editBtn.count()) { await editBtn.tap(); await p.waitForTimeout(300);
    ok((await p.textContent('#loc-trigger-text')).includes('Done project'), 'current place shown: ' + (await p.textContent('#loc-trigger-text')).replace(/^.*›/, '').trim());
    await p.tap('#loc-trigger'); await p.waitForTimeout(150);
    n = await names(); console.log('edit tree:', n.join(' | '));
    ok(n.includes('Done project'), 'its done parent stays so the current place is visible');
  } else console.log('skip edit check');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
