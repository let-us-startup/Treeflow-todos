// A new task starts in the location last chosen in the sheet, before the task last opened.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; const T = (id, title) => ({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 });
    s.tasks = [T('t', 'Tasks page'), T('n', 'Notifications'), T('c', 'Chat page')]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  const loc = async () => (await p.textContent('#loc-trigger-text')).replace(/^.*›/, '').trim();
  const closeBox = async () => { if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(250); } };
  const open = async () => { await p.evaluate(() => document.getElementById('fab-add-task').click()); await p.waitForTimeout(250); };
  const create = async (t) => { await p.fill('#task-title-input', t); await p.tap('#btn-save-task'); await p.waitForTimeout(350); await closeBox(); };
  const pick = async (q) => { await p.tap('#loc-trigger'); await p.waitForTimeout(120); await p.fill('#loc-dd-search', q); await p.waitForTimeout(120); await p.locator('#loc-dd-list .loc-opt').filter({ hasText: q }).first().tap(); await p.waitForTimeout(250); };
  const discard = async () => { await p.fill('#task-title-input', ''); await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(200); };
  const visit = async (id) => { await p.evaluate((id) => { localStorage.setItem('treeflow_recent_places', JSON.stringify([id])); }, id); };
  await visit('c'); await open(); ok(await loc() === 'Chat page', 'nothing chosen yet: the last opened task: ' + await loc());
  await create('Quiet one'); await visit('t'); await open(); ok(await loc() === 'Tasks page', 'leaving the filled-in place alone is not a choice: ' + await loc());
  await pick('Notifications'); await create('Sound');
  await visit('c'); await open(); ok(await loc() === 'Notifications', 'chosen in the sheet: comes first, even after opening another task: ' + await loc());
  await pick('Tasks page'); await discard(); await open(); ok(await loc() === 'Notifications', 'chosen but not created: not remembered: ' + await loc()); await discard();
  await p.reload(); await p.waitForTimeout(300); await open(); ok(await loc() === 'Notifications', 'still there after a reload'); await discard();
  // Where you tap still counts
  await p.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = 'c'; window.TreeFlowApp.render(); }); await open(); ok(await loc() === 'Chat page', 'inside a task: that task: ' + await loc()); await create('Inside');
  await p.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); }); await open(); ok(await loc() === 'Notifications', 'back at the top: the chosen one again: ' + await loc()); await discard();
  // Done or deleted: falls back
  await visit('t');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks.find(t => t.id === 'n').completed = true; window.TreeFlowApp.render(); }); await open(); ok(await loc() === 'Tasks page', 'that task is done: last opened: ' + await loc()); await discard();
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.tasks = s.tasks.filter(t => t.id !== 'n'); window.TreeFlowApp.render(); }); await open(); ok(await loc() === 'Tasks page', 'or deleted: ' + await loc()); await discard();
  // Top level is a choice too
  await p.evaluate(() => localStorage.setItem('treeflow_last_picks', '{"place":"__root"}')); await open(); ok(await loc() === 'Top level', 'Top level chosen: stays Top level: ' + await loc()); await discard();
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
