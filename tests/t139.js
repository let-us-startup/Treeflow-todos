// "Move down to subtask": the typed name (with its details) becomes the first subtask, and the name is free for the main task.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; s.tasks = [{ id: 'a', title: 'App', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  const M = '#btn-name-to-sub', name = () => p.inputValue('#task-title-input');
  const rows = () => p.$$eval('#sub-list .sub-row', e => e.map(r => r.dataset.lvl + ':' + r.querySelector('.sub-input').value).join(' | '));
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  ok(!(await p.isVisible(M)), 'nothing typed: no button');
  await p.tap('#loc-trigger'); await p.waitForTimeout(120); await p.fill('#loc-dd-search', 'App'); await p.waitForTimeout(100); await p.tap('#loc-dd-list .loc-opt:has(mark) .loc-opt-name'); await p.waitForTimeout(100);
  await p.fill('#task-title-input', 'Scroll bug'); await p.fill('#task-desc-input', 'on old phones');
  await p.tap('#sheet-chips .prop-chip:has-text("Priority")');
  await p.tap('#btn-add-subrow'); await p.fill('#sub-list .sub-row >> nth=0 >> .sub-input', 'Reproduce'); await p.keyboard.press('Enter'); await p.keyboard.type('Fix'); await p.keyboard.press('Enter');
  ok(await p.isVisible(M), 'typed: button shows');
  await p.focus('#task-title-input'); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/move-to-sub-before.png') });
  await p.tap(M); await p.waitForTimeout(200);
  ok(await name() === '' && await p.inputValue('#task-desc-input') === '' && await p.evaluate(() => document.activeElement.id) === 'task-title-input', 'name is free, cursor there');
  ok(await rows() === '0:Scroll bug | 1:Reproduce | 1:Fix', 'first subtask, the others under it: ' + await rows());
  ok(/★.*📝/.test(await p.textContent('#sub-list .sub-row >> nth=0 >> .sub-meta')) && !(await p.$('#sheet-chips .prio-on')), 'its details went with it: ' + await p.textContent('#sub-list .sub-row >> nth=0 >> .sub-meta'));
  ok((await p.textContent('#loc-trigger-text')).replace(/^.*›/, '').trim() === 'App' && !(await p.isVisible(M)) && await p.isDisabled('#btn-save-task'), 'place stays; main task needs a name');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/move-to-sub-after.png') });
  await p.tap('#name-trim-undo'); await p.waitForTimeout(150);
  ok(await name() === 'Scroll bug' && await p.inputValue('#task-desc-input') === 'on old phones' && !!(await p.$('#sheet-chips .prio-on')) && await rows() === '0:Reproduce | 0:Fix', 'Undo puts everything back: ' + await rows());
  await p.tap(M); await p.waitForTimeout(100); await p.keyboard.type('Chat page'); ok(!(await p.isVisible('#name-trim')), 'typing the main task drops the Undo');
  // once more: the main task becomes a subtask too
  await p.tap(M); await p.waitForTimeout(100); ok(await rows() === '0:Chat page | 1:Scroll bug | 2:Reproduce | 2:Fix', 'works again, one level deeper: ' + await rows());
  await p.tap('#name-trim-undo'); await p.waitForTimeout(100);
  await p.tap('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  const t = await p.evaluate(() => { const T = window.TreeFlowApp.getState().tasks, f = n => T.find(t => t.title === n), up = n => (T.find(t => t.id === f(n).parentId) || {}).title; return { chain: ['Reproduce', 'Fix', 'Scroll bug', 'Chat page'].map(up).join(), desc: f('Scroll bug').description, sub: f('Scroll bug').prioRank, main: f('Chat page').prioRank || null, n: T.length }; });
  ok(t.chain === 'Scroll bug,Scroll bug,Chat page,App' && t.desc === 'on old phones' && t.sub && !t.main && t.n === 5, 'saved: ' + JSON.stringify(t));
  // working on the subtasks drops the Undo; a closed sheet keeps the move as a draft
  await p.tap('#fab-add-task'); await p.waitForTimeout(250); await p.fill('#task-title-input', 'One'); await p.tap(M); await p.waitForTimeout(80);
  await p.fill('#sub-list .sub-input', 'One more'); ok(!(await p.isVisible('#name-trim')), 'editing the subtask drops the Undo');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.tap('#fab-add-task'); await p.waitForTimeout(300);
  ok(await rows() === '0:One more' && await name() === '', 'kept as a draft');
  await p.tap('#btn-draft-discard'); await p.waitForTimeout(250);
  await p.tap('#btn-add-subrow'); await p.fill('#sub-list .sub-input', 'Sub'); await p.tap('#sub-list [data-act="more"]'); await p.waitForTimeout(200);
  ok(!(await p.isVisible(M)), 'not in a subtask\'s own details');
  await p.tap('#btn-sub-back'); await p.waitForTimeout(100); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('#task-output .row-edit-action').click()); await p.waitForTimeout(250);
  ok(!(await p.isVisible(M)), 'not when editing');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
