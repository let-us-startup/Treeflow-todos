// Drilled in: the path and Back sit at the top of the task card, above its title.
const { chromium, devices } = require('playwright');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); const n = Date.now();
 s.tasks = [{ id: 'a', title: 'Marketing, reach out clients', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '' },
 { id: 'b', title: 'Chanchal didi challenge pcos/pcod', parentId: 'a', completed: false, tagIds: [], createdAt: n + 1, dueDate: '', estimateMin: 30 },
 { id: 'c', title: 'Draft the message', parentId: 'b', completed: false, tagIds: [], createdAt: n + 2, dueDate: '' }]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
await p.reload(); await p.waitForTimeout(200);
await p.tap('.task-title-btn:text-is("Marketing, reach out clients")'); await p.waitForTimeout(150);
await p.tap('.task-title-btn:text-is("Chanchal didi challenge pcos/pcod")'); await p.waitForTimeout(150);
console.log('bar visible:', await p.isVisible('#focus-bar'), '| path:', await p.innerText('.focused-root-path'), '| title:', await p.innerText('.focused-root-title'));
await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/card-path.png'), clip: { x: 0, y: 0, width: 390, height: 520 } });
await p.tap('.focused-root-path .crumb-btn:text-is("Marketing, reach out clients")'); await p.waitForTimeout(150);
console.log('after crumb tap title:', await p.innerText('.focused-root-title'), '| path:', await p.innerText('.focused-root-path'));
await p.tap('.task-title-btn:text-is("Chanchal didi challenge pcos/pcod")'); await p.waitForTimeout(150);
await p.tap('#btn-focus-back'); await p.waitForTimeout(150);
console.log('after back title:', await p.innerText('.focused-root-title'));
await p.tap('#btn-focus-back'); await p.waitForTimeout(150);
console.log('top level, card gone:', !(await p.$('.focused-root-card')), '| back parked hidden:', !(await p.isVisible('#btn-focus-back')), '| errors:', errs);
await b.close(); })();
