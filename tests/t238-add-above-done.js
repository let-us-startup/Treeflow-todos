// The end of a list: "+ Add Subtask Here" / "+ Add Task" first, then the show/hide completed button. Same in every view.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; };
  for (const [size, opts] of [['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }], ['computer', { viewport: { width: 1280, height: 800 } }]]) {
    const p = await (await b.newContext(opts)).newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
    const show = async (mode, group, focus, done) => { await p.evaluate(({ mode, group, focus, done }) => {
      const s = window.TreeFlowApp.getState(), n = Date.now(), today = new Date().toLocaleDateString('en-CA');
      s.tasks = [{ id: 'a' }, { id: 'k1', parentId: 'a' }, { id: 'k2', parentId: 'a', completed: done }, { id: 'b', completed: done }].map((x, i) => ({ title: x.id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n, order: i, dueDate: today, startDate: '', ...x }));
      document.getElementById('mode-' + mode).click(); s.showCompleted = false; s.hideDoneParents = true; s.showHiddenParents = false; s.groupByPrimary = group; s.groupBySecondary = 'none'; s.focusedTaskId = focus; window.TreeFlowApp.render();
    }, { mode, group, focus, done }); await p.waitForTimeout(250); };
    const order = () => p.evaluate(() => { const add = document.querySelector('#task-output .list-end-actions .btn'), n = document.querySelectorAll('#hidden-done-note'), a = add.getBoundingClientRect(), d = n[0].getBoundingClientRect(), rows = [...document.querySelectorAll('.col-main .task-row, #task-output > .task-row')].map(r => r.getBoundingClientRect().bottom);
      return { good: n.length === 1 && a.height > 0 && a.bottom < d.top && rows.every(y => y <= a.top), add: add.innerText.replace(/\s+/g, ' '), done: n[0].innerText }; });
    for (const mode of ['execute', 'plan']) for (const group of ['none', 'timeline']) for (const focus of [null, 'a']) for (const done of [true, false]) {
      await show(mode, group, focus, done); const o = await order();
      ok(o.good && o.add.includes(focus ? 'Add Subtask Here' : 'Add Task'), `${size}, ${mode}, ${group}, ${focus ? 'opened task' : 'list'}: ${o.add} / ${o.done}`);
    }
    await show('execute', 'none', 'a', true); await p.locator('#task-output .list-end-actions').scrollIntoViewIfNeeded(); await p.screenshot({ path: `screenshots/t238-${size}.png` });
    await p.click('#hidden-done-note'); await p.waitForTimeout(300); const s = await order(); ok(s.good && /^Hide 1 completed/.test(s.done), 'after Show: ' + s.done);
    await p.click('#hidden-done-note'); await p.waitForTimeout(300); ok(/hidden · Show/.test((await order()).done), 'after Hide');
    await p.click('#task-output .list-end-actions .btn'); ok(await p.isVisible('#task-title-input'), 'the button still opens the box'); ok(!errs.length, 'no errors ' + errs);
  }
  await b.close(); process.exit(fails ? 1 : 0);
})();
