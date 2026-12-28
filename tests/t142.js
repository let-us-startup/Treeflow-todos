// Once the location is changed by hand, no more suggestions until that task is created.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 });
    s.tasks = [T('t', 'Tasks page', null), T('n', 'Local notification', null), T('c', 'Chat page', null), T('c2', 'Chat page header', 'c')]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  const open = async () => { await p.tap('#fab-add-task'); await p.waitForTimeout(250); };
  const type = async (t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(230); };
  const quiet = async () => !(await p.isVisible('#loc-suggest')) && !(await p.isVisible('#loc-best')) && !(await p.isVisible('#loc-more'));
  const loc = async () => (await p.textContent('#loc-trigger-text')).replace(/^.*›/, '').trim();
  const pick = async (sel, q) => { await p.tap('#loc-trigger'); await p.waitForTimeout(120); if (q) { await p.fill('#loc-dd-search', q); await p.waitForTimeout(100); } await p.tap(sel); await p.waitForTimeout(250); };
  await open(); await type('Local notification sound'); ok(await p.isVisible('#loc-best'), 'not chosen yet: suggests');
  await p.tap('#loc-best'); await p.waitForTimeout(250);
  await type('Chat page sound not playing'); ok(!(await p.isVisible('#loc-best')) && await p.isVisible('.loc-none') && await loc() === 'Local notification', 'suggestion tapped: nothing from other places for a new name, place kept');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-quiet.png') });
  await p.tap('#btn-clear-title'); await type('Tasks page scroll'); ok(!(await p.isVisible('#loc-best')) && await loc() === 'Local notification', 'name cleared: still nothing from elsewhere, place kept');
  await pick('#loc-dd-list .loc-opt:has(mark) .loc-opt-name', 'Tasks'); ok(await loc() === 'Tasks page', 'the button still searches');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  ok(await p.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Scroll' && t.parentId === 't')), 'created in the chosen place');
  await open(); await type('Chat page bug'); ok(await p.isVisible('#loc-best'), 'next task: suggests again');
  await pick('#loc-dd-list .loc-opt .loc-opt-name:text-is("Top level")'); ok(await loc() === 'Top level', 'Top level picked');
  await type('Chat page mute'); ok(await p.isVisible('#loc-best') && await loc() === 'Top level', 'Top level: searches everywhere, the place stays');
  // The draft remembers the choice
  await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(300); await open();
  ok(await p.inputValue('#task-title-input') === 'Chat page mute' && await loc() === 'Top level', 'draft reopened: same place');
  await type('Local notification off'); ok(await loc() === 'Top level', 'and it stays while typing');
  await p.tap('#btn-draft-discard'); await p.waitForTimeout(200); await type('Chat page mute'); ok(await p.isVisible('#loc-best'), 'draft thrown away: suggests again');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
