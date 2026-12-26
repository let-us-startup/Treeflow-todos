const { chromium, devices } = require('./with-priority');
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  // finger swipe on the row whose title is `title`: moves by dx,dy in steps; optional pause to screenshot
  async function swipe(title, dx, dy = 0, shot = null, startOnSelector = null) {
    return p.evaluate(async ({ title, dx, dy, shot, startOnSelector }) => {
      const row = [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent.startsWith(title) && r.offsetParent);
      const startEl = startOnSelector ? row.querySelector(startOnSelector) : row;
      const r = startEl.getBoundingClientRect();
      const x0 = r.left + r.width * (startOnSelector ? 0.5 : 0.7), y0 = r.top + r.height / 2;
      const ev = (type, x, y, el) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
      ev('pointerdown', x0, y0, startEl);
      const steps = 10;
      for (let i = 1; i <= steps; i++) { ev('pointermove', x0 + dx * i / steps, y0 + dy * i / steps, row); await new Promise(r => setTimeout(r, 16)); }
      const info = { transform: row.style.transform, label: row.parentElement.querySelector('.swipe-bg-label')?.textContent, ready: row.parentElement.classList.contains('swipe-ready') };
      if (shot) { window.__hold = true; return info; }
      ev('pointerup', x0 + dx, y0 + dy, row);
      startEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x0 + dx, clientY: y0 + dy }));
      return info;
    }, { title, dx, dy, shot, startOnSelector });
  }
  const titles = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.map(t => t.title.slice(0, 14)).join(' | '));
  const n = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.length);
  console.log('start:', await n(), 'tasks');
  // 1. short swipe -> springs back
  let r = await swipe('Creator & Team', -80); await p.waitForTimeout(300);
  console.log('1 short swipe:', JSON.stringify(r), '-> tasks', await n(), '| transform after:', JSON.stringify(await p.$eval('.task-row', e => e.style.transform)));
  // 2. screenshot mid-swipe past threshold
  r = await swipe('Creator & Team', -230, 0, true); await p.waitForTimeout(100);
  console.log('2 past threshold:', JSON.stringify(r));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/swipe-ready.png') + '', clip: { x: 0, y: 330, width: 390, height: 140 } });
  await p.evaluate(() => { const row = document.querySelector('.swipe-wrap.swiping > .task-row'); const r = row.getBoundingClientRect(); row.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: r.left, clientY: r.top })); });
  await p.waitForTimeout(300); console.log('  cancel -> tasks', await n());
  // 3. full swipe deletes, undo restores order
  const before = await titles();
  r = await swipe('Creator & Team', -260); await p.waitForTimeout(300); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(600);
  console.log('3 full swipe -> tasks', await n(), '| toast:', await p.textContent('#toast'));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/swipe-undo.png') + '', clip: { x: 0, y: 560, width: 390, height: 160 } });
  await p.click('.toast-undo'); await p.waitForTimeout(200);
  console.log('  undo -> tasks', await n(), '| same order:', (await titles()) === before);
  // 4. parent with subtasks
  r = await swipe('Launch TreeFlow', -260); await p.waitForTimeout(300); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(600);
  console.log('4 parent swipe -> tasks', await n(), '| toast:', await p.textContent('#toast'));
  await p.click('.toast-undo'); await p.waitForTimeout(200); console.log('  undo -> tasks', await n(), '| same order:', (await titles()) === before);
  // 5. vertical drag does nothing
  r = await swipe('Weekly Training', -20, 120); await p.waitForTimeout(300);
  console.log('5 vertical drag:', JSON.stringify(r), '-> tasks', await n());
  // 6. swipe that starts on the checkbox: deletes, does not tick
  r = await swipe('Pick up firm tofu', -260, 0, null, '.task-checkbox'); await p.waitForTimeout(300); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(600);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.title.startsWith('Pick up')));
  console.log('6 swipe from checkbox -> deleted:', !st, '| toast:', await p.textContent('#toast'));
  await p.click('.toast-undo'); await p.waitForTimeout(200);
  console.log('  restored and still unticked:', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.title.startsWith('Pick up')).completed === false));
  // 7. plain tap on checkbox still ticks
  await p.tap('.task-row:has-text("Creator & Team") .task-checkbox'); await p.waitForTimeout(200);
  await pickToggle(p);
  console.log('7 tap still ticks:', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.title.startsWith('Creator')).completed));
  // 8. Focus view: swipe a priority task in the Priority group
  await p.tap('#mode-execute').then(() => p.tap('#views-bar >> text=By Time')); await p.waitForTimeout(150);
  r = await swipe('Launch TreeFlow', -260); await p.waitForTimeout(300); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(600);
  console.log('8 Focus priority swipe -> lane:', await p.$$eval('#prio-lane .task-title-btn', e => e.map(x => x.textContent.slice(0, 14)).join(' / ')), '| toast:', await p.textContent('#toast'));
  // 9. sheet Delete now has Undo
  await p.tap('#mode-plan'); await p.tap('.task-row:has-text("Weekly Training") .row-edit-action'); await p.waitForTimeout(250);
  await p.tap('#btn-delete-task'); await p.waitForTimeout(200); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(300); console.log('9 sheet delete toast:', await p.textContent('#toast'));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
