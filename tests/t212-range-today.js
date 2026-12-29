// "Done for today" on a task with a start and a due date: gone for today, back tomorrow, its dates and status kept. Not on its last day.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }); c.setDefaultTimeout(8000); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; }, wait = (ms = 250) => p.waitForTimeout(ms);
  await p.clock.install({ time: new Date(new Date().setHours(11, 0, 0, 0)) });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
  const day = (k) => p.evaluate((k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, k);
  const D = {}; for (const k of [-3, -2, -1, 0, 1, 3]) D[k] = await day(k);
  const set = async (list) => { await p.evaluate((list) => { const s = window.TreeFlowApp.getState(), n = Date.now(); s.tasks = list.map((x, i) => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n, order: i, dueDate: '', startDate: '', ...x })); s.showCompleted = false; s.showHiddenParents = false; document.getElementById('mode-plan').click(); s.showCompleted = false; s.showHiddenParents = false; s.includeSubtasks = true; window.TreeFlowApp.render(); }, list); await wait(); };
  const T = (id) => p.evaluate((i) => window.TreeFlowApp.getState().tasks.find(t => t.id === i), id);
  const row = (id) => p.locator(`#task-output .task-row[data-task-id="${id}"]`).first(), seen = (id) => row(id).isVisible();
  const box = async (id) => { await row(id).locator('.task-checkbox').click(); await wait(); }, shut = async () => { await p.click('#pick-backdrop [aria-label="Close"]'); await wait(); };
  const has = () => p.isVisible('#pick-done-today'), pick = async (n) => { await p.click(`#pick-backdrop .pick-item:has(.pick-name:text-is("${n}"))`); await wait(); };
  await set([{ id: 'range', startDate: D[-2], dueDate: D[3], status: 'planning', estimateMin: 60 }, { id: 'kid', parentId: 'range' }, { id: 'first', startDate: D[0], dueDate: D[1] }, { id: 'last', startDate: D[-2], dueDate: D[0] }, { id: 'late', startDate: D[-3], dueDate: D[-1] },
    { id: 'soon', startDate: D[1], dueDate: D[3] }, { id: 'plain', dueDate: D[1] }, { id: 'none' }]);
  for (const [id, want] of [['range', true], ['first', true], ['last', false], ['late', false], ['soon', false], ['plain', false], ['none', false]]) { await box(id); ok(await has() === want, `${id}: ${want ? 'offered' : 'not offered'}`); await shut(); }
  await box('range'); const words = (await p.innerText('#pick-backdrop')).replace(/\s+/g, ' ');
  ok(/Done for today Comes back tomorrow/.test(words) && /Closed The whole task is finished/.test(words), 'both say what they do'); await p.screenshot({ path: 'screenshots/t212-box.png' });
  await pick('Done for today'); let t = await T('range');
  ok(!t.completed && t.startDate === D[-2] && t.dueDate === D[3] && t.status === 'planning' && !t.doneLog, 'dates and status kept, not finished');
  ok(!(await seen('range')) && !(await seen('kid')) && await seen('first'), 'it and its subtask are out of the list'); ok(/Done for today · back tomorrow/.test(await p.innerText('#toast')), await p.innerText('#toast'));
  ok(/1 completed task hidden/.test(await p.innerText('#hidden-done-note')), 'the list says so: ' + await p.innerText('#hidden-done-note'));
  await p.click('#toast button'); await wait(); ok(await seen('range') && !(await T('range')).dayDone, 'Undo');
  await box('range'); await pick('Done for today'); await p.click('#hidden-done-note'); await wait();
  ok(/Done today/.test(await row('range').innerText()) && await seen('kid'), 'Show brings it with "Done today"'); await p.screenshot({ path: 'screenshots/t212-shown.png' });
  await box('range'); ok(await p.$eval('#pick-done-today', e => e.classList.contains('sel')), 'marked in the box'); await shut();
  await row('range').locator('[data-rest-undo]').click(); await wait(); t = await T('range'); ok(!t.dayDone && t.status === 'planning', 'its chip takes it back');
  await box('range'); await pick('Done for today'); await box('range'); await pick('Open'); t = await T('range'); ok(!t.dayDone && !t.status, 'Open: working on it again');
  // Opened, its subtasks are there
  await box('range'); await pick('Done for today'); await row('range').locator('.task-title-btn').click(); await wait(400); ok(await seen('kid'), 'opened: its subtasks show');
  // From the task's own box
  await set([{ id: 'range', startDate: D[-2], dueDate: D[3], prioRank: 1 }]); await row('range').locator('[title="Edit task"]').click(); await wait(400); await p.click('#sheet-status-chip'); await wait(); await pick('Done for today');
  ok(/Done for today/.test(await p.innerText('#sheet-status-chip')), 'also in the edit box'); await p.click('#btn-save-task'); await wait(500); ok((await T('range')).dayDone && !(await seen('range')), 'and saved');
  // The parent can't be closed as if this one were finished
  await set([{ id: 'top' }, { id: 'part', parentId: 'top', startDate: D[-1], dueDate: D[3] }]); await box('part'); await pick('Done for today'); await box('top'); await pick('Closed'); ok(await p.isVisible('#subs-backdrop.open') && !(await T('top')).completed, 'a parent still asks about it'); await p.keyboard.press('Escape'); await p.evaluate(() => document.getElementById('subs-backdrop').classList.remove('open'));
  // Next day it is back by itself, while the app stays open; on its last day only Closed is left
  await set([{ id: 'range', startDate: D[-2], dueDate: D[1] }]); await box('range'); await pick('Done for today'); ok(!(await seen('range')), 'gone today');
  await p.clock.fastForward(14 * 3600000); await wait(400); ok(await day(0) === D[1] && await seen('range'), 'back the next day by itself');
  await box('range'); ok(!(await has()), 'its last day: Closed only'); await pick('Closed'); ok((await T('range')).completed, 'and that finishes it');
  ok(!errs.length, 'no errors ' + errs.join()); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
