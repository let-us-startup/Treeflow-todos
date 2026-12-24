// The location button carries a search icon: a tap opens the sheet with the cursor in its search box.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 });
    s.tasks = [T('t', 'Tasks page', null), T('n', 'Local notification', null), T('l', 'A place with a name that is much longer than the whole phone is wide', null)]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  const box = (s) => p.locator(s).boundingBox();
  const pick = async (n) => { await p.tap('#loc-trigger .loc-ico'); await p.waitForTimeout(120); const f = await p.evaluate(() => document.activeElement.id); await p.fill('#loc-dd-search', n); await p.waitForTimeout(100); await p.tap('#loc-dd-list .loc-opt:has(mark) .loc-opt-name'); await p.waitForTimeout(120); return f; };
  ok(await pick('Tasks page') === 'loc-dd-search', 'tapping the icon opens the sheet, ready to search');
  await p.fill('#task-title-input', 'Local notification sound'); await p.waitForTimeout(230);
  const t = await box('#loc-trigger'), i = await box('#loc-trigger .loc-ico'), x = await box('#loc-trigger-text'), s = await box('#loc-best');
  ok(i.x >= t.x && i.x + i.width <= x.x && Math.abs((i.y + i.height / 2) - (t.y + t.height / 2)) < 1.5 && t.height === 30, 'icon inside, before the name, same height as before');
  ok(Math.abs(s.y - t.y) < 2 && s.x > t.x + t.width && s.x + s.width <= 390, 'the suggestion still fits beside it');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-search-icon.png') });
  await pick('much longer');
  const l = await box('#loc-trigger'), li = await box('#loc-trigger .loc-ico'), lc = await box('#loc-trigger .caret');
  ok(l.x + l.width <= 390 && li.width === 13 && lc.x + lc.width <= l.x + l.width, 'a long name is cut, icon and arrow stay');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
