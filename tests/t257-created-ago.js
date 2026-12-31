// When a task was created: small on its card and on the opened task; a tap adds the date and time, without opening the task.
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const [name, opt] of [['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }], ['computer', { viewport: { width: 1280, height: 800 } }]]) {
    const c = await b.newContext({ ...opt, locale: 'en-IN', timezoneId: 'Asia/Kolkata' }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date('2026-12-17T15:00:00+05:30') });
    await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
    await p.goto('http://localhost:9/?demo=1');
    await p.evaluate(() => {
      const s = window.TreeFlowApp.getState(), at = (x) => new Date(x + '+05:30').getTime();
      const T = (id, when, x) => ({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: when && at(when), updatedAt: at('2026-12-17T09:00:00'), ...x });
      s.tasks = [T('now', '2026-12-17T09:00:00'), T('one', '2026-12-16T23:50:00'), T('two', '2026-12-15T16:05:00', { description: 'Some words' }), T('mon', '2026-11-10T10:00:00'), T('year', '2025-10-01T00:00:00'), T('none', 0), T('fol', '2026-12-15T10:00:00', { isFolder: true })];
      localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
    });
    await p.reload(); await p.waitForTimeout(300);
    const row = (id) => p.locator(`#task-output .task-row[data-task-id="${id}"] .made-when`), says = (id) => row(id).first().textContent();
    ok((await Promise.all(['now', 'one', 'two', 'mon', 'year'].map(says))).join('|').replace(/\s(am)/i, ' am') === 'Created today, 9:00 am|Created 1 day ago|Created 2 days ago|Created 1 month ago|Created 1 year ago', name + ': how long ago');
    await row('now').first().click(); ok(/^Created today · 17 Dec,? 2026, 9:00\sam$/i.test(await says('now')), name + ': today, after a tap the date too: ' + await says('now')); await row('now').first().click();
    ok(await row('none').count() === 0 && await row('fol').count() === 0, name + ': nothing when it is unknown, or on a folder');
    ok(await p.evaluate(() => { const l = document.querySelector('#task-output .task-row[data-task-id="two"] .task-meta-line'); return l.lastElementChild.classList.contains('made-when') && parseFloat(getComputedStyle(l.lastElementChild).fontSize) <= 11; }), name + ': small and last');
    await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t257-${name}.png`) });
    await row('two').first().click(); const long = await says('two');
    ok(/^Created 2 days ago · 15 Dec,? 2026, 4:05\s?pm$/i.test(long), name + ': a tap adds the date and time: ' + long);
    ok(await p.locator('.focused-root-card').isVisible() === false, name + ': the task did not open');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': it fits');
    await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t257-${name}-open.png`) });
    await row('year').first().click(); ok(/1 Oct,? 2025$/.test(await says('year')), name + ': only a day when there is no time: ' + await says('year'));
    await row('two').first().click(); ok(await says('two') === 'Created 2 days ago', name + ': a second tap closes it');
    await p.locator('#task-output .task-row[data-task-id="two"] .task-title-btn').click(); const card = p.locator('.focused-root-card .made-when');
    ok(await card.textContent() === 'Created 2 days ago', name + ': on the opened task too'); await card.click(); ok(/15 Dec/.test(await card.textContent()), name + ': and a tap shows the date there');
    await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t257-${name}-card.png`) });
    await c.close();
  }
  ok(!errs.length, 'no page errors ' + errs); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
