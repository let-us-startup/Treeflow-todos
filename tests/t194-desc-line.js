// One line of the description below the title on task cards.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let fails = 0; const errs = [], ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  for (const kind of ['phone', 'desktop']) {
    const cx = await b.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: 'dark' } : { viewport: { width: 1280, height: 800 } }), p = await cx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html') + '?demo=1');
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: n }, x);
      s.tasks = [T('long', 'Prep these', { description: 'Read the notes and make a list of everything that still needs to be bought before Friday\nThen call Asha', dueDate: '2030-01-05', estimateMin: 5 }), T('kid', 'Buy <b>milk</b>', { parentId: 'long', description: '- Two <i>litres</i>' }), T('kid2', 'Done kid', { parentId: 'long', completed: true, completedAt: Date.now(), description: 'Hidden' }),
        T('none', 'Call the bank', {}), T('blank', 'Blank', { description: '  \n ' }), T('same', 'Same words', { description: 'same words' }), T('ai', 'Improve the timer', { description: 'Goal\nMake the timer easy to pause.\n\nWhat to do\n1. Add a button' }), T('word', 'One word', { description: 'Goal' }),
        T('wide', 'No spaces', { description: 'x'.repeat(200) }), T('fin', 'Finished', { completed: true, completedAt: Date.now(), description: 'Old' })];
      s.showCompleted = true; s.focusedTaskId = null; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); });
    await p.waitForTimeout(300);
    const line = (id) => p.evaluate((id) => { const e = document.querySelector(`#task-output .task-row[data-task-id="${id}"] .row-desc`); return e ? e.textContent : ''; }, id);
    if (await p.$eval('#task-output', e => !e.querySelector('[data-task-id="kid"]'))) { await p.locator('.task-row[data-task-id="long"] .expand-btn').click(); await p.waitForTimeout(300); }
    ok(/^Read the notes .* Friday …$/.test(await line('long')) && await line('kid') === 'Two <i>litres</i>', kind + ': the first line, on subtasks too: ' + await line('kid'));
    ok(!(await line('none')) && !(await line('blank')) && !(await line('same')), 'none: no line');
    ok(await line('ai') === 'Make the timer easy to pause. …' && await line('word') === 'Goal', "without the AI's heading: " + await line('ai'));
    ok(!(await line('fin')) && !(await line('kid2')) && await p.locator('.task-row[data-task-id="fin"]').count() === 1, 'not on finished tasks');
    const box = await p.evaluate(() => { const r = document.querySelector('.task-row[data-task-id="long"]'), y = (s) => r.querySelector(s).getBoundingClientRect(); return { h: y('.row-desc').height, order: y('.task-title-btn').bottom <= y('.row-desc').top + 1 && y('.row-desc').bottom <= y('.subs-pill').top + 1, cut: r.querySelector('.row-desc').scrollWidth > r.querySelector('.row-desc').clientWidth, over: document.documentElement.scrollWidth <= innerWidth + 1, wide: document.querySelector('.task-row[data-task-id="wide"]').getBoundingClientRect().right <= innerWidth }; });
    ok(box.h < 22 && box.order && (box.cut || kind === 'desktop') && box.over && box.wide, 'one line: title, description, subtasks; nothing sticks out ' + JSON.stringify(box));
    await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t194-${kind}.png`) });
    // Searching: the part that matches
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = 'friday'; window.TreeFlowApp.render(); }); await p.waitForTimeout(300);
    ok(await p.evaluate(() => { const r = document.querySelector('#task-output .task-row[data-task-id="long"]'); return !!r && !r.querySelector('.row-desc') && /Friday/.test(r.querySelector('.row-snippet').textContent); }), 'searching: the part that matches, once');
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = ''; window.TreeFlowApp.render(); }); await p.waitForTimeout(300);
    await p.locator('.task-row[data-task-id="long"] .row-desc').click(); await p.waitForTimeout(400); ok(await p.evaluate(() => window.TreeFlowApp.getState().focusedTaskId === 'long'), 'a tap opens the task');
    ok(await line('kid') === 'Two <i>litres</i>', 'inside the task too');
    await cx.close();
  }
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs)); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
