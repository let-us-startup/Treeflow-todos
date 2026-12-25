const { chromium, devices } = require('./with-priority');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#btn-more'); await p.tap('#btn-open-samples'); await p.tap('#btn-load-sample'); await p.waitForTimeout(600);
  await p.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await p.tap('#mode-execute'); await p.waitForTimeout(150); await p.tap('#prio-lane .prio-more'); await p.waitForTimeout(150);
  await p.evaluate(() => window.scrollTo(0, document.getElementById('prio-lane').getBoundingClientRect().top + scrollY - 10));
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')));
  const snap = async () => Object.fromEntries((await S()).tasks.map(t => [t.id, JSON.stringify(t)]));
  const lane = () => p.$$eval('#prio-lane .task-row', r => r.map(x => x.querySelector('.task-title-btn').textContent.slice(0, 12)).join(' / '));
  console.log('header:', await p.$eval('.prio-lane-head', e => e.textContent.replace(/\s+/g, ' ').trim()));
  console.log('start :', await lane());
  // touch: hold-then-drag with synthetic pointer + touch events (finger)
  const fingerDrag = (fromIdx, toIdx, holdMs, onTarget = '.task-content') => p.evaluate(async ({ fromIdx, toIdx, holdMs, onTarget }) => {
    const rows = [...document.querySelectorAll('#prio-lane .task-row')];
    const el = rows[fromIdx].querySelector(onTarget) || rows[fromIdx];
    const r = el.getBoundingClientRect(), t = rows[toIdx].getBoundingClientRect();
    const x = r.left + 20, y0 = r.top + r.height / 2, y1 = toIdx > fromIdx ? t.top + t.height * 0.8 : t.top + t.height * 0.2;
    const pe = (type, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
    pe('pointerdown', y0);
    await new Promise(r => setTimeout(r, holdMs));
    const lifted = !!document.querySelector('.task-node.prio-drag-active');
    for (let i = 1; i <= 12; i++) { pe('pointermove', y0 + (y1 - y0) * i / 12); await new Promise(r => setTimeout(r, 16)); }
    pe('pointerup', y1);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y1 }));
    return lifted;
  }, { fromIdx, toIdx, holdMs, onTarget });
  let before = await snap();
  console.log('finger hold+drag #4→#1 lifted:', await fingerDrag(3, 0, 500)); await p.waitForTimeout(250);
  let after = await snap();
  console.log('   ', await lane(), '| tasks changed:', Object.keys(after).filter(k => after[k] !== before[k]).length, '| toast:', await p.textContent('#toast'), '| drilled in:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  // mouse: hold then drag #1 -> #3
  before = await snap();
  const a = await p.locator('#prio-lane .task-row >> nth=0 >> .task-content').boundingBox();
  const c = await p.locator('#prio-lane .task-row >> nth=2').boundingBox();
  await p.mouse.move(a.x + 20, a.y + 10); await p.mouse.down(); await p.waitForTimeout(500);
  await p.mouse.move(a.x + 20, c.y + c.height * 0.8, { steps: 10 });
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/hold-drag.png') + '' });
  await p.mouse.up(); await p.waitForTimeout(250);
  after = await snap();
  console.log('mouse hold+drag #1→#3:', await lane(), '| tasks changed:', Object.keys(after).filter(k => after[k] !== before[k]).length, '| drilled in:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  // hold without moving: nothing changes, doesn't open the task
  before = await lane();
  await p.mouse.move(a.x + 20, a.y + 10); await p.mouse.down(); await p.waitForTimeout(550); await p.mouse.up(); await p.waitForTimeout(200);
  console.log('hold, no move: order same:', (await lane()) === before, '| drilled in:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  // moving early cancels the hold (a scroll or swipe, not a reorder)
  before = await lane();
  console.log('move before 0.4s -> lifted:', await fingerDrag(1, 3, 120), '| order same:', (await lane()) === before);
  // holding the checkbox doesn't start a reorder
  console.log('hold on checkbox lifted:', await fingerDrag(1, 3, 500, '.task-checkbox'));
  await p.waitForTimeout(250);
  const ticked = (await S()).tasks.filter(t => t.completed).length;
  // (letting go on the checkbox opened the status picker)
  if (await p.isVisible('#pick-backdrop.open')) await p.click('#pick-backdrop .icon-btn');
  // Esc cancels
  before = await lane();
  await p.mouse.move(a.x + 20, a.y + 10); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.move(a.x + 20, c.y + 40, { steps: 6 }); await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(200);
  console.log('Esc cancels:', (await lane()) === before);
  // quick tap on the title still opens the task
  await p.tap('#prio-lane .task-row >> nth=0 >> .task-title-btn'); await p.waitForTimeout(200);
  console.log('quick tap opens task:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(150);
  // swipe left in the Priority group still deletes
  const n0 = (await S()).tasks.length;
  await p.evaluate(async () => {
    const row = document.querySelectorAll('#prio-lane .task-row')[1]; const r = row.getBoundingClientRect(); const x0 = r.left + r.width * 0.6, y0 = r.top + r.height / 2;
    const ev = (t, x) => row.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y0 }));
    ev('pointerdown', x0); for (let i = 1; i <= 10; i++) { ev('pointermove', x0 - 26 * i); await new Promise(r => setTimeout(r, 16)); } ev('pointerup', x0 - 260);
  });
  await p.waitForTimeout(600);
  console.log('swipe-left in Priority still deletes:', (await S()).tasks.length < n0, '| toast:', await p.textContent('#toast'));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
