// Tips for first-time users: one at a time, two a day, gone for good after "Got it" or after using the feature; ⋯ > Tips.
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), errs = [];
  const open = async (opt, keep = {}) => { const c = await b.newContext(opt), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript((k) => { if (!localStorage.getItem('treeflow_tips_test')) { localStorage.setItem('treeflow_tips_test', '1'); if (k.first) localStorage.setItem('treeflow_tips', JSON.stringify(k)); } }, keep);
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); return p; };
  const tip = (p, ms = 3500) => p.waitForSelector('.first-tip:not([hidden])', { timeout: ms }).then(() => p.innerText('.first-tip b'), () => '');
  const fits = (p) => p.evaluate(() => { const r = document.querySelector('.first-tip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
  const kept = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_tips') || '{}')), shot = (p, n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/' + n + '.png') });
  const phone = { ...devices['iPhone 13'], deviceScaleFactor: 1 }, yesterday = { first: '2020-01-01' };
  const one = async () => { // the first day
    const p = await open(phone); ok(await tip(p) === 'Put a task in Priority' && await fits(p), 'Plan: the star first'); await shot(p, 't216-star');
    ok(!/owner|team/i.test(await p.innerText('.first-tip')), 'no team words without a team');
    await p.tap('.first-tip-ok'); ok(!(await p.isVisible('.first-tip')) && !!(await kept(p)).done.star, 'Got it closes it');
    ok(await tip(p, 2200) === '', 'one for each visit to a screen');
    await p.tap('#mode-execute'); ok(await tip(p) === 'Keep your filters as a view' && await fits(p), 'Execute: save a view'); await shot(p, 't216-view');
    await p.tap('#btn-save-view'); ok(!(await p.isVisible('.first-tip')) && await p.isVisible('#saveview-form') && !!(await kept(p)).done.view, 'using the button works at once and counts as seen');
    await p.keyboard.press('Escape'); await p.evaluate(() => { const c = document.getElementById('btn-close-saveview'); if (c.getClientRects().length) c.click(); });
    await p.evaluate(() => { const k = JSON.parse(localStorage.getItem('treeflow_tips')); delete k.done.star; localStorage.setItem('treeflow_tips', JSON.stringify(k)); }); await p.reload(); await p.tap('#mode-plan');
    ok(await tip(p) === 'Put a task in Priority', 'closed without an answer: it comes back'); await p.tap('.first-tip-ok'); await p.reload(); ok(await tip(p, 2500) === '', 'after Got it and a reload: nothing more');
    await p.context().close();
  };
  const two = async () => { // the next day, off and on
    const p = await open(phone, { ...yesterday, done: { star: 9 } }); ok(await tip(p) === 'Swipe a task' && await fits(p), 'the next day: swiping'); await shot(p, 't216-swipe');
    await p.tap('.first-tip-off'); ok(!(await p.isVisible('.first-tip')) && /Tips are off/.test(await p.innerText('#toast')), 'Turn off tips'); await p.tap('#mode-execute'); ok(await tip(p, 2200) === '', 'off is off');
    await p.tap('#btn-more'); ok(/Tips: Off/.test(await p.innerText('#btn-tips')), 'the menu says Off'); await shot(p, 't216-menu'); await p.tap('#btn-tips'); ok((await kept(p)).off === false && await tip(p) === 'Keep your filters as a view', 'on again: they come back');
    await p.context().close();
  };
  const three = async () => { // typing, a box on top, two a day
    const p = await open(phone); await tip(p); await p.tap('#btn-more'); await p.tap('#btn-open-samples'); await p.waitForTimeout(700); ok(!(await p.isVisible('.first-tip')), 'a box on top: the tip goes away'); await p.tap('#btn-close-sample-modal');
    ok(await tip(p) === 'Put a task in Priority', 'and it is back after it'); await p.tap('#btn-search-toggle'); await tip(p); await p.locator('#search-input').pressSequentially('a'); ok(!(await p.isVisible('.first-tip')) && !((await kept(p)).done || {}).star, 'typing: it steps aside, not counted as seen');
    const n = Date.now(), q = await open(phone, { ...yesterday, shown: { mic: n, lock: n }, done: { mic: n, lock: n } }); ok(await tip(q, 2500) === '', 'two were shown today: no more today');
    await p.context().close();
  };
  const four = async () => { // a computer and the smallest phone
    const p = await open({ viewport: { width: 1280, height: 800 } }, { ...yesterday, done: { star: 9 } }); ok(await tip(p, 2500) === '', 'a computer: nothing about swiping'); await p.click('#mode-execute'); ok(await tip(p) === 'Keep your filters as a view' && await fits(p), 'the view tip on a computer'); await shot(p, 't216-wide');
    const q = await open({ ...phone, viewport: { width: 360, height: 640 } }); ok(await tip(q) !== '' && await fits(q), 'the smallest phone'); await q.evaluate(() => document.getElementById('btn-theme-toggle').click()); await shot(q, 't216-small');
  };
  await Promise.all([one(), two(), three(), four()]);
  ok(!errs.length, 'no page errors ' + errs); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
