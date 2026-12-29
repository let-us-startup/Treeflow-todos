// Copy takes the title and description, the same in the Edit box and on the task's page; a group's switches are kept at once; the time question also with subtasks; the ⋯ menu fits a small screen.
const { chromium, devices } = require('playwright'); const path = require('path');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ ...devices['Pixel 5'], viewport: { width: 360, height: 560 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); let n = 0; const day = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString('en-CA'); };
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n }, x);
    s.tasks = [T('site', 'Website'), T('pay', 'Fix the payment page', { parentId: 'site', description: 'It is slow.\nMake it fast.' }), T('k1', 'Shrink the pictures', { parentId: 'pay', description: 'Under 100 KB' }), T('k2', 'Measure it', { parentId: 'k1', completed: true, completedAt: 5 }), T('now', 'Now', { dueDate: day(0) }), T('old', 'Late one', { dueDate: day(-1) })];
    s.activeViewId = 'view-timeline'; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300); const clip = () => p.evaluate(() => navigator.clipboard.readText());
  await p.tap('#mode-plan'); await p.waitForTimeout(150); await p.evaluate(() => window.TreeFlowApp.openTask('pay')); await p.waitForTimeout(200); await p.tap('#focused-root-copy-btn'); await p.waitForTimeout(150);
  const card = await clip(), said = await p.textContent('#toast'); await p.evaluate(() => navigator.clipboard.writeText('')); await p.tap('#focused-root-edit-btn'); await p.waitForTimeout(400); await p.tap('#btn-copy-title'); await p.waitForTimeout(150);
  const want = 'Fix the payment page\n\nIt is slow.\nMake it fast.';
  ok(await clip() === want, 'copy in the Edit box: ' + JSON.stringify(await clip())); ok(await p.textContent('#toast') === 'Title and description copied', await p.textContent('#toast')); ok(card === want && said === 'Title and description copied', "the task's page copies the same: " + JSON.stringify(card));
  await p.waitForTimeout(300); const at = await p.evaluate(() => { const t = document.getElementById('toast').getBoundingClientRect(), f = document.querySelector('#task-sheet .sheet-footer').getBoundingClientRect(); return { above: t.bottom <= f.top, oneLine: t.height < 42, fits: t.left >= 0 && t.right <= innerWidth, tick: !!document.querySelector('#toast.show.copied svg') }; });
  ok(Object.values(at).every(Boolean), 'the message: a tick, one line, above Save ' + JSON.stringify(at));
  await p.waitForTimeout(2300); ok(!(await p.$('#toast.show')), 'it goes away by itself');
  await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(400);
  // ⋯ menu on a small screen
  await p.evaluate(() => { for (let i = 0; i < 9; i++) { const e = document.querySelector('.more-item').cloneNode(true); document.getElementById('more-menu').prepend(e); } }); await p.tap('#btn-more'); await p.waitForTimeout(150); const m = await p.locator('#more-menu').boundingBox(); ok(m.y + m.height <= 560, 'the ⋯ menu ends on the screen and scrolls: ' + (m.y + m.height)); await p.tap('#btn-more');
  // Start folded, then a refresh without Save
  await p.tap('#btn-focus-back'); await p.waitForTimeout(150); if (await p.isVisible('#btn-focus-back')) await p.tap('#btn-focus-back'); await p.tap('#mode-execute'); await p.waitForTimeout(150); await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  const head = p.locator('#task-output .group-header:has-text("Today")').first(), shown = () => p.isVisible('#task-output .task-row[data-task-id="now"]'); ok(await shown(), 'Today is open: ' + (await p.innerText('#task-output')).slice(0, 300).replace(/\n/g, ' | ')); await head.locator('.group-menu-btn').tap(); await p.waitForTimeout(200); await p.locator('#pick-backdrop [data-opt="folded"]').check({ force: true }); await p.waitForTimeout(150);
  ok(/Saved right away/.test(await p.textContent('#pick-backdrop')), 'says so'); await p.evaluate(() => document.getElementById('pick-backdrop').classList.remove('open')); await p.reload(); await p.waitForTimeout(300); ok(!(await shown()), 'folded after a refresh');
  await p.tap('#views-bar .view-chip:has-text("Deadlines")'); await p.waitForTimeout(150); await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250); ok(!(await shown()) && await p.isVisible('#task-output .task-row[data-task-id="old"]'), 'and when the view is opened again; only this group');
  // A new task with subtasks asks for its time too
  await p.tap('#mode-plan'); await p.evaluate(() => document.querySelector('.fab-add').click()); await p.waitForTimeout(400); await p.fill('#task-title-input', 'New parent'); await p.evaluate(() => document.getElementById('btn-add-subrow').click()); await p.locator('#sub-list .sub-input').last().fill('Its kid'); await p.tap('#btn-save-task'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.getElementById('time-snackbar').classList.contains('show')), 'the time and date question comes'); ok(await p.evaluate(() => { const s = window.TreeFlowApp.getState().tasks, t = s.find(x => x.title === 'New parent'); return s.some(x => x.parentId === t.id); }), 'with its subtask');
  ok(!errs.length, 'no page errors ' + errs.join()); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
