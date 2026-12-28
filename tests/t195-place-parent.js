// The place button in the task box: "Parent › Place", the parent shortened first.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let fails = 0; const errs = [], ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const cx = await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' }), p = await cx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html') + '?demo=1');
  const LONG = 'Mobile app redesign for the whole company this year', PLACE = 'A place with a very long name that never fits here at all';
  await p.evaluate(([L, P]) => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, title, parentId) => ({ id, title, parentId: parentId || null, completed: false, tagIds: [], createdAt: ++n, updatedAt: n });
    s.tasks = [T('tf', 'TreeFlow'), T('page', 'Tasks page', 'tf'), T('deep', 'Deep <b>one</b>', 'page'), T('big', L), T('bp', 'Tasks page', 'big'), T('a', 'App'), T('ap', P, 'a'), T('bl', P, 'big')]; window.TreeFlowApp.render(); }, [LONG, PLACE]);
  const at = async (id) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); document.querySelector('.fab-add').click(); }, id); await p.waitForTimeout(350); };
  const text = () => p.textContent('#loc-trigger-text'), shut = async () => { await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(300); };
  const cut = () => p.evaluate(() => { const q = (s) => document.querySelector('#loc-trigger-text ' + s), c = (e) => e.scrollWidth > e.clientWidth, r = document.getElementById('loc-trigger').getBoundingClientRect(); return { over: c(q('.loc-over')), place: (() => { const e = q('.loc-in'), g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.02; })(), seen: q('.loc-over').clientWidth, h: Math.round(r.height), fits: r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1 }; });
  const pic = (n) => p.screenshot({ path: path.resolve(__dirname, `../screenshots/t195-${n}.png`) });
  await at('tf'); ok(await text() === 'TreeFlow', 'no parent above: only its name'); const h = await p.evaluate(() => Math.round(document.getElementById('loc-trigger').getBoundingClientRect().height)); await shut();
  await at('page'); let c = await cut(); ok(await text() === 'TreeFlow›Tasks page' && !c.over && !c.place && c.h === h, 'its parent before it, on one line: ' + await text()); await pic(1); await shut();
  await at('deep'); ok(await text() === 'Tasks page›Deep <b>one</b>', 'one level above, not the whole path'); await shut();
  await at('bp'); c = await cut(); ok(c.over && !c.place && c.fits && c.h === h, 'long parent: shortened, the place stays whole ' + JSON.stringify(c)); await pic(2); await shut();
  await at('ap'); c = await cut(); ok(!c.over && c.place && c.fits, 'long place: shortened, a short parent stays ' + JSON.stringify(c)); await shut();
  await at('bl'); c = await cut(); ok(c.over && c.place && c.seen > 25 && c.fits, 'both long: both can be told ' + JSON.stringify(c)); await pic(3); await shut();
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = 'deep'; window.TreeFlowApp.render(); document.getElementById('focused-root-edit-btn').click(); }); await p.waitForTimeout(350); ok(await text() === 'TreeFlow›Tasks page', 'when editing too');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs)); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
