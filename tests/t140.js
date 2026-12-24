// Activity log wording: one save becomes one clear entry, also where a tap changes many fields at once.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.waitForTimeout(200);
  const run = (tasks, changes) => p.evaluate(([tasks, changes]) => {
    const s = window.TreeFlowApp.getState();
    const T = (x) => ({ title: x.id, parentId: null, completed: false, tagIds: [], ...x });
    const before = tasks.map(T); s.tasks = before.map(t => ({ ...t, ...(changes[t.id] || {}) })).filter(t => !t.gone);
    return window.TreeFlowApp.activityEntries(before.map(prev => ({ prev, next: s.tasks.find(t => t.id === prev.id) || null }))).map(e => e.taskId + ':' + e.type + (e.text ? ':' + e.text : ''));
  }, [tasks, changes]).then(x => x.join(' | '));
  const y = new Date().getFullYear();
  let r = await run([{ id: 'r', repeatDays: [1, 2], dueDate: y + '-03-01', doneLog: [] }, { id: 'k', parentId: 'r', completed: true }], { r: { dueDate: y + '-03-02', doneLog: [{ at: 5 }] }, k: { completed: false } });
  ok(r === 'r:completed', 'a repeating round: one entry, no date or subtask noise: ' + r);
  r = await run([{ id: 'r', repeatDays: [1], dueDate: y + '-03-02', doneLog: [{ at: 5 }] }], { r: { dueDate: y + '-03-01', doneLog: null } });
  ok(r === 'r:reopened', 'taking a round back: ' + r);
  r = await run([{ id: 'a', prioRank: 1 }], { a: { completed: true, prioRank: null } });
  ok(r === 'a:completed', 'finishing: ' + r);
  r = await run([{ id: 'a', completed: true }], { a: { completed: false } });
  ok(r === 'a:reopened', 'reopening: ' + r);
  r = await run([{ id: 'a' }, { id: 'b' }], { a: { parentId: 'b', prioRank: 3, tagIds: ['x'], startDate: y + '-03-01', isFolder: true } });
  ok(r === 'a:changed:Moved to “b” · Start → Mar 1 · Added to Priority · Turned into a folder · Tags changed', 'several at once: ' + r);
  r = await run([{ id: 'a', prioRank: 1 }, { id: 'b', prioRank: 2 }], { a: { prioRank: 2, spentMs: 5000, updatedAt: 9, order: 4 }, b: { prioRank: 1 } });
  ok(r === '', 'reordering and the timer are not logged: ' + r);
  r = await run([{ id: 'a' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }], { a: { gone: 1 }, b: { gone: 1 }, c: { gone: 1 } });
  ok(r === 'a:deleted:with 2 subtasks', 'delete: ' + r);
  r = await run([{ id: 'a' }], { a: { status: 'planning' } });
  ok(r === 'a:changed:Status → Planning', 'status: ' + r);
  r = await run([{ id: 'a', status: 'planning' }], { a: { status: 'review' } });
  ok(r === 'a:completed:In review', 'a Done status counts as finished: ' + r);
  r = await run([{ id: 'a', status: 'review' }], { a: { completed: true } });
  ok(r === '', 'closing what was already finished adds nothing: ' + r);
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
