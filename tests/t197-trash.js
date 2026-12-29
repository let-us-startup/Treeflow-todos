// Trash: deleted tasks can be brought back for 3 days, then they are gone.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; }, KEY = 'treeflow_state_v1', DAY = 86400000;
  const saved = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), names = async () => (await saved()).tasks.map(t => t.title).sort().join();
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const seed = async (tasks, trash) => { await p.evaluate(([k, tasks, trash]) => { const s = window.TreeFlowApp.getState(); s.tasks = tasks; s.trash = trash; s.focusedTaskId = null; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, tasks, trash]); await p.reload(); await p.waitForTimeout(300); };
  const T = (id, parentId = null, more = {}) => ({ id, title: id, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, order: 1, ...more });
  const del = async (id) => { await p.evaluate((t) => [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent.trim() === t).querySelector('[title^="Edit"]').click(), id); await p.waitForTimeout(350); await p.locator('#task-sheet').getByRole('button', { name: /^Delete/ }).first().click(); await p.waitForTimeout(250); };
  const open = async () => { await p.tap('#btn-more'); await p.tap('#btn-open-trash'); await p.waitForTimeout(250); }, shut = () => p.click('#trash-backdrop [aria-label="Close"]'), list = async () => (await p.innerText('#trash-backdrop .video-body')).replace(/\s+/g, ' ');
  await seed([T('Trip', null, { description: 'Pack' }), T('Hotel', 'Trip'), T('Flight', 'Trip'), T('Stay')]);
  await open(); ok(/for 3 days, then they are deleted forever/.test(await list()) && /Trash is empty/.test(await list()), 'empty at first'); await shut();
  await del('Trip'); ok(/bring it back from Trash for 3 days/.test(await p.innerText('#delete-task-backdrop')), 'the question says so'); await p.click('.del-yes'); await p.waitForTimeout(300);
  let s = await saved(); ok(await names() === 'Stay' && s.trash.length === 3 && s.trash.every(t => t.trashRoot === 'Trip' && t.trashedAt), 'out of the tasks, in the trash');
  await p.locator('#toast button').first().click(); await p.waitForTimeout(200); s = await saved(); ok(await names() === 'Flight,Hotel,Stay,Trip' && !s.trash.length && !s.tasks.some(t => 'trashedAt' in t), 'Undo');
  await del('Trip'); await p.click('.del-yes'); await p.reload(); await p.waitForTimeout(300); await open(); ok(/Trip 3 days left · 2 subtasks Restore/.test(await list()), 'there after a reload: ' + await list()); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/trash-1.png') });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fits');
  await p.click('.trash-back'); await p.waitForTimeout(250); s = await saved(); ok(await names() === 'Flight,Hotel,Stay,Trip' && s.tasks.find(t => t.id === 'Hotel').parentId === 'Trip' && s.tasks.find(t => t.id === 'Trip').description === 'Pack' && !s.tasks.some(t => 'trashRoot' in t) && /Trash is empty/.test(await list()), 'restored, all of it'); await shut();
  // A subtask first, then what it was in
  const old = Date.now(); await seed([T('Stay')], [T('Hotel', 'Trip', { trashedAt: old - DAY, trashRoot: 'Hotel' }), T('Trip', null, { trashedAt: old - 2.9 * DAY, trashRoot: 'Trip' }), T('Late', null, { trashedAt: old - 3.1 * DAY, trashRoot: 'Late' })]);
  await open(); const l = await list(); ok(/Hotel 2 days left.*Trip 3 hours left/.test(l) && !/Late/.test(l), 'newest first, the old one not shown: ' + l);
  await p.locator('.trash-back').first().click(); await p.waitForTimeout(200); ok(/at the top level/.test(await p.innerText('#toast')) && (await saved()).tasks.find(t => t.id === 'Hotel').parentId === null, 'its place is gone: top level');
  await p.waitForTimeout(8300); ok((await saved()).trash.map(t => t.id).join() === 'Trip', 'after 3 days it is gone for good');
  await p.click('.trash-drop'); await p.waitForTimeout(250); ok(/can't be undone/.test(await p.innerText('#pick-backdrop.open')), 'asks first'); await p.locator('#pick-backdrop.open .pick-item').first().click(); await p.waitForTimeout(200); ok(!(await saved()).trash.length, 'deleted forever'); await shut();
  // Delete all, empty the trash; a backup has none of it
  await seed([T('A'), T('A1', 'A'), T('A2', 'A1'), T('B')]); await p.tap('#btn-more'); await p.tap('#btn-open-delete-all'); await p.click('#btn-delete-all-confirm'); await p.waitForTimeout(200); await open(); ok(/A 3 days left · 2 subtasks/.test(await list()) && await p.locator('.trash-row').count() === 2 && !(await saved()).tasks.length, 'Delete all goes there too: ' + await list()); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/trash-2.png') });
  await p.locator('.trash-row:has-text("A 3") .trash-back, .trash-row .trash-back').first().click(); await p.waitForTimeout(200); const left = (await saved()).trash.length; ok(left === 1 || left === 3, 'one of them restored');
  await seed([T('A')], [T('X', null, { trashedAt: old, trashRoot: 'X' }), T('Y', null, { trashedAt: old, trashRoot: 'Y' })]); await open(); await p.click('.trash-all'); await p.waitForTimeout(250); await p.locator('#pick-backdrop.open .pick-item').first().click(); await p.waitForTimeout(200); ok(/Trash is empty/.test(await list()) && await names() === 'A', 'Empty trash');
  ok(!errs.length, 'errors: ' + (errs.join() || 'none')); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
