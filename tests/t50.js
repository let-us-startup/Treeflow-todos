const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')));
  const snap = async () => Object.fromEntries((await S()).tasks.map(t => [t.id, JSON.stringify(t)]));
  const diff = (a, b) => Object.keys(b).filter(k => a[k] !== b[k]);
  const tree = () => p.evaluate(() => {
    const walk = (list, depth) => [...list.children].filter(n => n.classList.contains('task-node')).flatMap(n => {
      const t = n.querySelector(':scope > .swipe-wrap .task-title-btn').textContent.slice(0, 18);
      const kids = n.querySelector(':scope > .task-children');
      return [' '.repeat(depth * 2) + t, ...(kids ? walk(kids, depth + 1) : [])];
    });
    return walk(document.querySelector('#task-output > .task-list'), 0).join(' | ');
  });
  // hold `title` for holdMs, then move the finger to `zone` (top / mid / bottom) of row `targetTitle`
  const holdDrag = (title, targetTitle, zone, holdMs = 500, finish = 'pointerup') => p.evaluate(async ({ title, targetTitle, zone, holdMs, finish }) => {
    const rowOf = t => [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent === t && r.offsetParent);
    const row = rowOf(title); const el = row.querySelector('.task-content');
    const r = el.getBoundingClientRect(); const x = r.left + 30, y0 = r.top + r.height / 2;
    const pe = (type, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 3, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
    pe('pointerdown', y0); await new Promise(res => setTimeout(res, holdMs));
    const lifted = !!document.querySelector('.plan-drag-ghost');
    const tr = rowOf(targetTitle).getBoundingClientRect();
    const y1 = zone === 'top' ? tr.top + tr.height * 0.12 : zone === 'bottom' ? tr.top + tr.height * 0.9 : tr.top + tr.height * 0.5;
    for (let i = 1; i <= 12; i++) { pe('pointermove', y0 + (y1 - y0) * i / 12); await new Promise(res => setTimeout(res, 16)); }
    const mark = ['drag-over-before', 'drag-over-after', 'drag-over-nest'].find(c => document.querySelector('#task-output .task-row.' + c)) || 'none';
    if (finish === 'escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    else pe('pointerup', y1);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return { lifted, mark };
  }, { title, targetTitle, zone, holdMs, finish });

  console.log('start:', await tree());
  // 1. reorder at top level: Creator above Launch? (Launch is first) -> move "Creator & Team Check-ins" before "Weekly Training & Meal Prep"
  let before = await snap();
  console.log('1 hold+drag Creator → top of Weekly:', JSON.stringify(await holdDrag('Creator & Team Check-ins', 'Weekly Training & Meal Prep', 'top')));
  await p.waitForTimeout(250); let after = await snap();
  console.log('  ', await tree(), '| changed:', diff(before, after).length, '| creation times same:', (await S()).tasks.every(t => JSON.parse(before[t.id]).createdAt === t.createdAt), '| toast:', await p.textContent('#toast'), '| drilled in:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  // 2. nest: Creator into the middle of Weekly Training
  before = await snap();
  console.log('2 hold+drag Creator → middle of Weekly:', JSON.stringify(await holdDrag('Creator & Team Check-ins', 'Weekly Training & Meal Prep', 'mid')));
  await p.waitForTimeout(250); after = await snap();
  console.log('  ', await tree(), '| changed:', diff(before, after).length, '| toast:', await p.textContent('#toast'));
  // 3. move a subtask out to top level: "Pick up firm tofu" to below "Launch TreeFlow v1 Release"... use bottom of the last top-level row
  console.log('3 hold+drag Pick up → top of Launch:', JSON.stringify(await holdDrag('Pick up firm tofu, eggs & spinach', 'Launch TreeFlow v1 Release', 'top')));
  await p.waitForTimeout(250); console.log('  ', await tree());
  // 4. can't drop a parent into its own subtask
  before = await snap();
  console.log('4 Launch → its own subtask:', JSON.stringify(await holdDrag('Launch TreeFlow v1 Release', 'Verify backup JSON round-trip', 'mid')));
  await p.waitForTimeout(250); after = await snap(); console.log('   nothing changed:', diff(before, after).length === 0);
  // 5. Esc cancels
  before = await snap();
  console.log('5 Esc:', JSON.stringify(await holdDrag('Weekly Training & Meal Prep', 'Launch TreeFlow v1 Release', 'top', 500, 'escape')));
  await p.waitForTimeout(200); after = await snap(); console.log('   nothing changed:', diff(before, after).length === 0);
  // 6. hold without moving, quick tap, early move
  before = await snap();
  await p.evaluate(async () => { const el = [...document.querySelectorAll('#task-output .task-row')][0].querySelector('.task-content'); const r = el.getBoundingClientRect();
    const pe = t => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 4, pointerType: 'touch', isPrimary: true, button: 0, clientX: r.left + 30, clientY: r.top + 10 }));
    pe('pointerdown'); await new Promise(res => setTimeout(res, 550)); pe('pointerup'); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await p.waitForTimeout(200); after = await snap();
  console.log('6 hold, no move: changed', diff(before, after).length, '| drilled in:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  console.log('  early move lifted:', (await holdDrag('Weekly Training & Meal Prep', 'Launch TreeFlow v1 Release', 'top', 100)).lifted);
  await p.waitForTimeout(150);
  await p.tap('#task-output .task-row >> nth=0 >> .task-title-btn'); await p.waitForTimeout(200);
  console.log('  quick tap opens task:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(150);
  // 7. with a search, holding explains instead of dragging
  await p.tap('#btn-search-toggle'); await p.fill('#search-input', 'e'); await p.waitForTimeout(250);
  const r7 = await holdDrag('Weekly Training & Meal Prep', 'Launch TreeFlow v1 Release', 'top');
  console.log('7 during search lifted:', r7.lifted, '| toast:', await p.textContent('#toast'));
  await p.fill('#search-input', ''); await p.waitForTimeout(250);
  // 8. swipe still deletes in Plan
  const n0 = (await S()).tasks.length;
  await p.evaluate(async () => { const row = [...document.querySelectorAll('#task-output .task-row')].find(r => r.offsetParent); const r = row.getBoundingClientRect(); const x0 = r.left + r.width * 0.6, y0 = r.top + r.height / 2;
    const ev = (t, x) => row.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y0 }));
    ev('pointerdown', x0); for (let i = 1; i <= 10; i++) { ev('pointermove', x0 - 26 * i); await new Promise(r => setTimeout(r, 16)); } ev('pointerup', x0 - 260); });
  await p.waitForTimeout(300); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(600); console.log('8 swipe still deletes:', (await S()).tasks.length < n0); await p.tap('.toast-undo');
  // 9. Execute rows outside the Priority group don't lift
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  const lifted9 = await p.evaluate(async () => { const row = [...document.querySelectorAll('#task-output > .group-section .task-row')].find(r => r.offsetParent); if (!row) return 'no row';
    const el = row.querySelector('.task-content'); const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 8, pointerType: 'touch', isPrimary: true, button: 0, clientX: r.left + 20, clientY: r.top + 10 }));
    await new Promise(res => setTimeout(res, 500)); const l = !!document.querySelector('.plan-drag-ghost, .prio-drag-active');
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: r.left + 20, clientY: r.top + 10 })); return l; });
  console.log('9 Execute time-group row lifted:', lifted9);
  // screenshot mid-drag in Plan
  await p.tap('#mode-plan'); await p.waitForTimeout(150); await p.evaluate(() => window.scrollTo(0, 0));
  await p.evaluate(async () => {
    const rowOf = t => [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent.startsWith(t) && r.offsetParent);
    const el = rowOf('Weekly Training').querySelector('.task-content'); const r = el.getBoundingClientRect(); const x = r.left + 30, y0 = r.top + r.height / 2;
    const pe = (type, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
    pe('pointerdown', y0); await new Promise(res => setTimeout(res, 500));
    const tr = rowOf('Launch TreeFlow').getBoundingClientRect(); const y1 = tr.top + tr.height * 0.5;
    for (let i = 1; i <= 10; i++) { pe('pointermove', y0 + (y1 - y0) * i / 10); await new Promise(res => setTimeout(res, 16)); }
  });
  await p.waitForTimeout(100); await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/plan-hold-drag.png') + '' });
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
