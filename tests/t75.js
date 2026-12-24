// Subtasks first: when subtasks have estimates, their sum is used and the parent's own number is just a guess.
const { chromium, devices } = require('playwright');
const path = require('path');
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  // Served over http: on file:// pages Chromium sometimes drops localStorage on a reload when the machine is busy
  await ctx.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1'); await p.waitForFunction(() => localStorage.getItem('treeflow_state_v1'));
  await p.addInitScript(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1') || 'null'); if (!s || s.__t75) return; const n = Date.now(); s.__t75 = true;
    s.tasks = [
      { id: 'P', title: 'Payments', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '', estimateMin: 120 },
      { id: 'S1', title: 'Stripe keys', parentId: 'P', completed: false, tagIds: [], createdAt: n + 1, dueDate: '', estimateMin: 60 },
      { id: 'S2', title: 'Refunds', parentId: 'P', completed: false, tagIds: [], createdAt: n + 2, dueDate: '', estimateMin: 180 },
      { id: 'L', title: 'Logo', parentId: null, completed: false, tagIds: [], createdAt: n + 3, dueDate: '', estimateMin: 120 },
      { id: 'L1', title: 'Sketch', parentId: 'L', completed: false, tagIds: [], createdAt: n + 4, dueDate: '' }];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForSelector('#task-output .task-title-btn:text-is("Payments")');
  const chips = (t) => p.$$eval(`#task-output .task-row:has(.task-title-btn:text-is("${t}")) .task-meta-line`, els => els[0].innerText.replace(/\s+/g, ' '));
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  let c = await chips('Payments');
  ok(/≈ 4h/.test(c) && /guess 2h/.test(c), 'Payments shows subtasks\' 4h, own 2h as a guess: ' + c);
  c = await chips('Logo');
  ok(/2h/.test(c) && !/guess/.test(c), 'Logo (no estimated subtasks) uses its own 2h: ' + c);
  ok(/6h left/.test(await p.textContent('#task-count-pill')), 'list total 6h (4h + 2h): ' + await p.textContent('#task-count-pill'));
  await p.tap('#task-output .task-row:has(.task-title-btn:text-is("Refunds")) .task-checkbox'); await p.waitForTimeout(200);
  await pickToggle(p);
  c = await chips('Payments');
  ok(/≈ 1h left of 4h/.test(c), 'after Refunds is done: ' + c);
  ok(/3h left/.test(await p.textContent('#task-count-pill')), 'list total 3h: ' + await p.textContent('#task-count-pill'));
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/subtasks-first.png'), clip: { x: 0, y: 0, width: 390, height: 600 } });
  await p.tap('#task-output .task-row:has(.task-title-btn:text-is("Payments")) [data-quick="est"]'); await p.waitForTimeout(200);
  const menu = await p.innerText('.prio-menu');
  ok(/Subtasks add up to 4h · your guess 2h/i.test(menu) && /Start timer · 1h/.test(menu), 'estimate menu explains and timer uses 1h left: ' + menu.split('\n').slice(0, 2).join(' | '));
  await p.keyboard.press('Escape'); await p.mouse.click(5, 700); await p.waitForTimeout(150);
  await p.tap('.task-title-btn:text-is("Payments")'); await p.waitForTimeout(200);
  const card = await p.innerText('.focused-root-meta');
  ok(/guess 2h/.test(card) && /1 pending · 1h left · Total 4h/.test(card.replace(/\s+/g, ' ')), 'card: ' + card.replace(/\s+/g, ' '));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
