// Add/Edit sheet: add several nested subtasks while creating or editing a task.
const { chromium, devices } = require('playwright');
const path = require('path');
const APP = 'file://' + path.resolve(__dirname, '../public/index.html');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks = [{ id: 'x', title: 'Existing', parentId: null, completed: false, tagIds: [], createdAt: Date.now() - 1000, dueDate: '' }]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  const tree = () => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); const kids = (id) => s.tasks.filter(t => t.parentId === id).sort((a, b) => a.createdAt - b.createdAt);
    const walk = (id, d) => kids(id).map(t => '  '.repeat(d) + t.title + '\n' + walk(t.id, d + 1).join('')); return walk(null, 0).join(''); });
  const rows = () => p.$$eval('#sub-list .sub-row', r => r.map(x => x.dataset.lvl + ':' + x.querySelector('input').value).join(' | '));
  // 1. Create with typed, nested subtasks
  await p.tap('#fab-add-task'); await p.waitForTimeout(200);
  console.log('sheet note:', await p.textContent('#sub-head-note'), '| rows:', (await rows()) || '(none)');
  await p.fill('#task-title-input', 'Release v2');
  await p.tap('#btn-add-subrow'); await p.keyboard.type('Build'); await p.keyboard.press('Enter');
  await p.keyboard.type('Android'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter');
  await p.keyboard.type('iOS'); await p.keyboard.press('Enter');
  await p.keyboard.press('Enter'); // empty Enter steps back out
  await p.keyboard.type('Store listing'); await p.keyboard.press('Enter');
  await p.keyboard.type('Screenshots'); await p.tap('#sub-list .sub-row:last-child [data-act="in"]');
  console.log('rows:', await rows());
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/sheet-subtasks.png') });
  await p.tap('#btn-save-task'); await p.waitForTimeout(250);
  console.log('toast:', await p.textContent('#toast'));
  console.log('tree:\n' + await tree());
  // 2. Edit: add more, using paste of an indented list
  await p.tap('.task-row:has(.task-title-btn:text-is("Existing")) [title="Edit task"], .task-row:has(.task-title-btn:text-is("Existing")) .icon-action[aria-label*="Edit"]').catch(async () => {});
  await p.waitForTimeout(200);
  if (!(await p.evaluate(() => document.getElementById('task-sheet').classList.contains('open')))) { await p.evaluate(() => { document.querySelector('.task-title-btn').closest('.task-row'); }); }
  console.log('edit sheet open:', await p.evaluate(() => document.getElementById('task-sheet').classList.contains('open')), '| note:', await p.textContent('#sub-head-note'));
  await p.tap('#btn-add-subrow');
  await p.evaluate(() => { const i = document.querySelector('#sub-list .sub-row input'); const dt = new DataTransfer(); dt.setData('text/plain', '- Plan\n    - Research\n    - Sketch\n- Do it\n'); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  console.log('after paste rows:', await rows());
  // delete "Plan": its children move up a level
  await p.tap('#sub-list .sub-row:first-child [data-act="del"]');
  console.log('after removing Plan:', await rows());
  await p.tap('#btn-save-task'); await p.waitForTimeout(250);
  console.log('toast:', await p.textContent('#toast'));
  console.log('tree:\n' + await tree());
  // 3. Blank rows are ignored
  await p.tap('#fab-add-task'); await p.waitForTimeout(200); await p.fill('#task-title-input', 'Solo'); await p.tap('#btn-add-subrow'); await p.tap('#btn-add-subrow');
  console.log('blank rows reused:', (await p.$$('#sub-list .sub-row')).length);
  await p.tap('#btn-save-task'); await p.waitForTimeout(200);
  console.log('Solo children:', await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); const solo = s.tasks.find(t => t.title === 'Solo'); return s.tasks.filter(t => t.parentId === solo.id).length; }));
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
