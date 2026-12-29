// ← on an opened task leads to the screen you came from: the list, the search, Activity or the task before, not to a parent you never opened.
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
async function run(b, name, opts) {
  const p = await (await b.newContext(opts)).newPage(), errs = [], wait = (n) => p.waitForTimeout(n); p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); await wait(300);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(), d = new Date(), day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'), now = Date.now();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: now, updatedAt: now, dueDate: '' }, x);
    s.tasks = [...Array(12)].map((_, i) => T('f' + i, 'Filler ' + i, { dueDate: day, createdAt: 1 })).concat([T('a', 'Alpha'), T('b', 'Bravo', { parentId: 'a' }), T('c', 'Charlie', { parentId: 'b', dueDate: day }), T('d', 'Delta', { parentId: 'c' }), T('z', 'Zulu')]);
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await wait(300);
  const S = () => p.evaluate(() => { const s = window.TreeFlowApp.getState(); return { f: s.focusedTaskId || null, v: s.activeViewId, h: s.focusHistory.length }; });
  const open = async (id) => { await p.locator(`#task-output .task-row[data-task-id="${id}"] .task-title-btn`).first().click(); await wait(250); };
  const back = async () => { await p.click('#btn-focus-back'); await wait(250); };
  const crumb = async (t) => { await p.click(`.focused-root-path .crumb-btn:text-is("${t}")`); await wait(250); };
  const mode = async (m) => { await p.click(`#top-modes [data-mode="${m}"]`); await wait(250); };
  const say = (m) => name + ': ' + m;

  await mode('execute'); await p.click('#views-bar .view-chip:has-text("Timeline")'); await wait(250);
  await p.locator('#task-output .task-row[data-task-id="c"]').first().scrollIntoViewIfNeeded(); await wait(150);
  const v = (await S()).v, y = await p.evaluate(() => scrollY);
  await open('c'); ok((await S()).f === 'c', say('a subtask opened from the list'));
  await back(); let s = await S();
  ok(s.f === null && s.v === v, say('back: the same list, not its parent'));
  ok(Math.abs(await p.evaluate(() => scrollY) - y) < 60, say('at the same place in it'));
  await open('c'); await open('d'); await back(); ok((await S()).f === 'c', say('from a task inside it: back to that task'));
  await back(); ok((await S()).f === null, say('and then the list'));
  await open('c'); await crumb('Alpha'); ok((await S()).f === 'a', say('the path still goes up to a parent'));
  await back(); ok((await S()).f === null, say('back from there: the list'));

  await mode('plan'); 
  await open('a'); await open('b'); await open('c'); await crumb('Bravo'); s = await S(); ok(s.f === 'b' && s.h === 1, say('up the path keeps what was opened before'));
  await back(); ok((await S()).f === 'a', say('back: the task before')); await back(); ok((await S()).f === null, say('back: Plan'));

  await open('a'); await open('b'); await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusHistory.push('gone'); }); await back(); ok((await S()).f === 'a', say('a deleted task is skipped')); await back();

  await p.click('#btn-search-toggle'); await p.fill('#search-input', 'charl'); await wait(500); await open('c'); await back();
  ok((await S()).f === null && await p.inputValue('#search-input') === 'charl', say('from the search: the search again'));
  await p.click('#search-clear'); await wait(250);

  await mode('recent'); await p.click('[data-act-type="all"]'); await wait(250); await p.click('.act-row:has-text("Charlie")'); await wait(250); ok((await S()).f === 'c', say('opened from Activity'));
  await back(); ok((await S()).f === null && !!(await p.$('.act-day')), say('back: Activity'));
  ok(!errs.length, say('no errors ' + errs)); await p.context().close();
}
(async () => {
  const b = await chromium.launch();
  await run(b, 'phone', devices['iPhone 13']); await run(b, 'computer', { viewport: { width: 1280, height: 800 } });
  // The phone's own back button does the same
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); await p.waitForTimeout(300);
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(), T = (id, parentId) => ({ id, title: id, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, dueDate: '' }); s.tasks = [T('pa', null), T('kid', 'pa')]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300); await p.tap('#top-modes [data-mode="execute"]'); await p.waitForTimeout(250); await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(300);
  const f = () => p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId || null);
  await p.locator('#task-output .task-row[data-task-id="kid"] .task-title-btn').first().tap(); await p.waitForTimeout(400); ok(await f() === 'kid', "phone's back: a subtask is open");
  await p.goBack(); await p.waitForTimeout(400); ok(await f() === null, "phone's back: the list, not its parent");
  await b.close(); process.exit(bad ? 1 : 0);
})();
