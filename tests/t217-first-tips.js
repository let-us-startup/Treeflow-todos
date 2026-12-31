// Tips for first-time users: one at a time, two a day, gone for good after "Got it" or after using the feature; ⋯ > Tips.
const { chromium, devices } = require('playwright'), path = require('path');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), errs = [];
  const open = async (opt, keep = {}) => { const c = await b.newContext(opt), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript((k) => { if (!localStorage.getItem('treeflow_tips_test')) { localStorage.setItem('treeflow_tips_test', '1'); if (k.first) localStorage.setItem('treeflow_tips', JSON.stringify(k)); } }, keep);
    await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' })); // (a file:// page sometimes loses its localStorage on a reload)
    await p.goto('http://localhost:9/?demo=1'); return p; };
  const tip = (p, ms = 3500) => p.waitForSelector('.first-tip:not([hidden])', { timeout: ms }).then(() => p.innerText('.first-tip b'), () => '');
  const fits = (p) => p.evaluate(() => { const r = document.querySelector('.first-tip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
  const kept = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_tips') || '{}')), shot = (p, n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/' + n + '.png') });
  const phone = { ...devices['iPhone 13'], deviceScaleFactor: 1 }, yesterday = { first: '2020-01-01' };
  const MAIN = { mic: 9, record: 9, next: 9, bar: 9, prompt: 9, hide: 9, moveto: 9, clear: 9, status: 9, listmore: 9, boxmore: 9 };
  const one = async () => { // the first day: what helps to do tasks comes first
    const p = await open(phone); ok(await tip(p) === 'See where each task stands' && await fits(p), 'Plan: the status on every task'); await shot(p, 't217-status'); await p.locator('#task-output .status-chip').first().tap(); ok(!(await p.isVisible('.first-tip')) && !!(await kept(p)).done.status && await p.isVisible('#pick-backdrop'), 'a tap on it opens the statuses and counts as used'); await p.tap('#pick-backdrop [aria-label="Close"]'); await p.tap('#mode-execute'); ok(await tip(p) === 'Done, or not now?' && await fits(p), 'Execute: the circle'); await shot(p, 't217-hide');
    await p.tap('.first-tip-ok'); ok(!(await p.isVisible('.first-tip')) && !!(await kept(p)).done.hide, 'Got it closes it'); ok(await tip(p, 2200) === '', 'one for each visit to a screen');
    await p.reload(); ok(await tip(p, 2500) === '', 'after Got it and a reload: nothing more'); await p.context().close();
    // the main ones seen: now the others
    const q = await open(phone, { ...yesterday, done: { ...MAIN, swipe: 9 } }); ok(await tip(q) === 'Put a task in Priority' && await fits(q), 'then the others: the star'); await shot(q, 't217-star'); ok(!/owner|team/i.test(await q.innerText('.first-tip')), 'no team words without a team');
    await q.reload(); ok(await tip(q) === 'Put a task in Priority', 'closed without an answer: it comes back'); await q.context().close();
    const v = await open(phone, { ...yesterday, done: { ...MAIN, total: 9 } }); await v.tap('#mode-execute'); ok(await tip(v) === 'Keep your filters as a view' && await fits(v), 'save a view'); await shot(v, 't217-view');
    await v.tap('#btn-save-view'); ok(!(await v.isVisible('.first-tip')) && await v.isVisible('#saveview-form') && !!(await kept(v)).done.view, 'using the button works at once and counts as seen'); await v.context().close();
    const day = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); }, w = await open(phone, { first: day(-1), done: { ...MAIN, mic: 0 } }); ok(await tip(w, 2500) === '', 'a main one still to come: the others wait'); await w.context().close();
  };
  const two = async () => { // the next day, off and on
    const p = await open(phone, { ...yesterday, done: { ...MAIN, star: 9, total: 9 } }); ok(await tip(p) === 'Swipe a task' && await fits(p), 'the next day: swiping'); await shot(p, 't217-swipe');
    await p.tap('.first-tip-off'); ok(!(await p.isVisible('.first-tip')) && /Tips are off/.test(await p.innerText('#toast')), 'Turn off tips'); await p.tap('#mode-execute'); ok(await tip(p, 2200) === '', 'off is off');
    await p.tap('#btn-more'); ok(/Tips: Off/.test(await p.innerText('#btn-tips')), 'the menu says Off'); await shot(p, 't217-menu'); await p.tap('#btn-tips'); ok((await kept(p)).off === false && await tip(p) === 'Done, or not now?', 'on again: they come back');
    await p.context().close();
  };
  const three = async () => { // typing, a box on top, two a day
    const p = await open(phone, { ...yesterday, done: { ...MAIN, swipe: 9 } }); await tip(p); await p.tap('#btn-more'); await p.tap('#btn-open-samples'); await p.waitForTimeout(700); ok(!(await p.isVisible('.first-tip')), 'a box on top: the tip goes away'); await p.tap('#btn-close-sample-modal');
    ok(await tip(p) === 'Put a task in Priority', 'and it is back after it'); await p.tap('#btn-search-toggle'); await tip(p); await p.locator('#search-input').pressSequentially('a'); ok(!(await p.isVisible('.first-tip')) && !((await kept(p)).done || {}).star, 'typing: it steps aside, not counted as seen');
    const n = Date.now(), q = await open(phone, { ...yesterday, shown: { mic: n, lock: n }, done: { mic: n, lock: n } }); ok(await tip(q, 2500) === '', 'two were shown today: no more today');
    await p.context().close();
  };
  const four = async () => { // a computer and the smallest phone
    const p = await open({ viewport: { width: 1280, height: 800 } }, { ...yesterday, done: { ...MAIN, star: 9, total: 9, made: 9 } }); ok(await tip(p, 2500) === '', 'a computer: nothing about swiping'); await p.click('#mode-execute'); ok(await tip(p) === 'Keep your filters as a view' && await fits(p), 'the view tip on a computer'); await shot(p, 't217-wide');
    const q = await open({ ...phone, viewport: { width: 360, height: 640 } }); await q.tap('#mode-execute'); ok(await tip(q) !== '' && await fits(q), 'the smallest phone'); await q.evaluate(() => document.getElementById('btn-theme-toggle').click()); await shot(q, 't217-small');
  };
  const six = async () => { // when a task was created: the tip points at it, and tapping it counts as using it
    const p = await open(phone, { ...yesterday, done: { ...MAIN, star: 9, total: 9, swipe: 9, view: 9, link: 9 } }); ok(await tip(p) === 'See when a task was created' && await fits(p), 'when it was created'); await shot(p, 't217-made');
    await p.locator('.made-when').first().tap(); ok(!!(await kept(p)).done.made, 'a tap on it counts as used'); await p.context().close();
  };
  const five = async () => { // the newest first, hiding and the total
    const p = await open(phone, { first: '2026-12-30', done: { star: 9 } }); await p.tap('#mode-execute'); ok(await tip(p) === 'Done, or not now?', 'someone from before: the new main one');
    await p.locator('#task-output .task-row .task-checkbox').first().tap(); ok(!((await kept(p)).done || {}).hide, 'tapping the circle alone is not using it'); await p.tap('#pick-snooze'); await p.waitForTimeout(200); await p.tap('#pick-backdrop .pick-item:has(.pick-name:text-is("2 hours"))'); await p.waitForTimeout(200); ok(!!(await kept(p)).done.hide, 'hiding one is');
    for (let i = 0; i < 5 && !((await kept(p)).done || {}).moveto; i++) { // (a reload sometimes brings back an older localStorage from a file:// page: then once more)
      await p.evaluate(() => { const k = JSON.parse(localStorage.getItem('treeflow_tips')); k.done = { ...k.done, swipe: 9, mic: 9, record: 9, next: 9, bar: 9, prompt: 9, moveto: 9, hide: 9, clear: 9, status: 9, listmore: 9, boxmore: 9 }; localStorage.setItem('treeflow_tips', JSON.stringify(k)); }); await p.waitForTimeout(600); await p.reload();
    }
    await p.tap('#mode-plan'); await p.waitForTimeout(400); await p.tap('#mode-execute'); ok(await tip(p) === 'Your total for today' && await fits(p), 'the total'); await shot(p, 't217-total'); await p.tap('#view-total'); ok(!(await p.isVisible('.first-tip')) && !!(await kept(p)).done.total, 'a tap on it opens it and counts');
    const src = require('fs').readFileSync(path.resolve(__dirname, '../public/index.html'), 'utf8'), a = src.indexOf('        const TIPS = {'), rows = src.slice(a, src.indexOf('\n        };', a)).split('\n').slice(1), wrong = rows.filter(l => !/^ {10}\w+: \{ (main: true, )?on: "20\d\d-\d\d-\d\d", .*\bat: .*\bhead: ".{5,40}", text: /.test(l));
    ok(rows.length >= 11 && !wrong.length, rows.length + ' tips, each with a day, a place, a title and a text ' + wrong.map(l => l.trim().slice(0, 40)));
    await p.context().close();
  };
  await Promise.all([one(), two(), three(), four(), five(), six()]);
  ok(!errs.length, 'no page errors ' + errs); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
