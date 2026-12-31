// ⋮ above the list: show completed, expand all and what counts in the total, on a phone and on a computer.
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [], shot = (p, n) => p.screenshot({ path: path.resolve(__dirname, `../screenshots/t268-${n}.png`) });
  const run = async (name, opt) => {
    const p = await (await b.newContext(opt)).newPage(), wait = (ms = 200) => p.waitForTimeout(ms); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const day = new Date().toLocaleDateString('en-CA');
      s.tasks = [{ id: 'a' }, { id: 'kid', parentId: 'a' }, { id: 'fin', completed: true, completedAt: Date.now() }, ...Array.from({ length: 30 }, (_, i) => ({ id: 'x' + i }))].map(t => ({ title: t.id, parentId: null, completed: false, tagIds: [], dueDate: day, estimateMin: 30, createdAt: ++n, order: n, ...t })); window.TreeFlowApp.render(); });
    const open = () => p.isVisible('#list-more-menu'), rows = () => p.$$eval('#list-more-menu .more-item', l => l.filter(e => e.offsetWidth).map(e => e.querySelector('span').firstChild.textContent).join()), dots = () => p.click('#btn-list-more');
    const row = (id) => p.isVisible(`#task-output .task-row[data-task-id="${id}"]`), fits = () => p.evaluate(() => { const r = document.getElementById('list-more-menu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
    await p.click('#mode-execute'); await wait(300);
    ok(!(await open()) && !(await p.isVisible('#btn-done-toggle')) && !(await p.isVisible('#btn-expand-collapse-all')) && !(await p.isVisible('#view-total-set')), name + ': only ⋮ on screen'); await shot(p, name + '-shut');
    await dots(); ok(await open() && await fits() && await p.getAttribute('#btn-list-more', 'aria-expanded') === 'true', name + ': ⋮ opens the menu, all of it in sight'); await shot(p, name + '-open');
    ok(/^Show completed tasks,(Expand|Collapse) all,What counts in the total$/.test(await rows()), name + ': the three in it: ' + await rows()); ok(/✓ 1 completed/.test(await p.innerText('#btn-done-toggle')), name + ': with how many are completed');
    await dots(); ok(!(await open()), name + ': ⋮ again closes it'); await dots(); await p.keyboard.press('Escape'); ok(!(await open()), name + ': so does Escape');
    await dots(); await p.click('#btn-more'); ok(!(await open()) && await p.isVisible('#more-menu'), name + ': the ⋯ at the top takes its place'); await p.keyboard.press('Escape');
    await p.mouse.move(100, 500); await p.evaluate(() => window.scrollTo(0, 700)); await wait(400); ok(!(await open()), name + ': scrolling down closes it'); await p.evaluate(() => window.scrollTo(0, 0)); await wait(400);
    await dots(); await p.click('#view-total-set'); await wait(); ok(!(await open()) && /What counts in the total/.test(await p.innerText('#pick-backdrop')), name + ': the total opens its box'); await p.click('#pick-backdrop .icon-btn'); await wait();
    await p.click('#mode-plan'); await wait(300); await dots(); ok(/^Show completed tasks,(Expand|Collapse) all$/.test(await rows()), name + ': Plan has no total: ' + await rows()); await p.click('#btn-done-toggle'); await wait(); ok(!(await open()) && await row('fin'), name + ': completed tasks show, the menu is shut');
    await dots(); ok(/^Hide completed/.test(await rows()), name + ': now it says Hide'); await p.click('#btn-done-toggle'); await wait(); ok(!(await row('fin')), name + ': hidden again');
    const was = await row('kid'); await dots(); await p.click('#btn-expand-collapse-all'); await wait(); ok(await row('kid') === !was, name + ': expand / collapse works');
    await p.click('#mode-recent'); await wait(300); console.log('  in Activity:', await p.isVisible('#btn-list-more') ? (await dots(), await rows()) : 'no ⋮'); await p.keyboard.press('Escape'); await p.click('[data-act-type="created"]'); await wait(); ok(!(await p.isVisible('#btn-list-more')), name + ': no list to switch in Activity, so no ⋮');
    await p.context().close();
  };
  await Promise.all([run('phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }), run('small', { ...devices['iPhone 13'], deviceScaleFactor: 1, viewport: { width: 320, height: 600 }, colorScheme: 'dark' }), run('computer', { viewport: { width: 1440, height: 900 } })]);
  ok(!errs.length, 'no page errors ' + errs); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
