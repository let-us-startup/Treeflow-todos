const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')));
  const task = (t) => S().then(s => s.tasks.find(x => x.title === t));
  const row = t => `#task-output .task-row:has(.task-title-btn:text-is("${t}"))`;
  // 1. header + search
  console.log('1 header buttons:', await p.$$eval('.header-actions > .icon-btn', b => b.map(x => x.getAttribute('aria-label')).join(' | ')), '| search bar hidden:', await p.$eval('#search-bar', e => e.hidden));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/q-1.png') + '', clip: { x: 0, y: 0, width: 390, height: 330 } });
  await p.tap('#btn-search-toggle'); await p.waitForTimeout(100);
  console.log('  tap 🔍: open', !(await p.$eval('#search-bar', e => e.hidden)), '| focused:', await p.evaluate(() => document.activeElement.id));
  await p.keyboard.type('tofu'); await p.waitForTimeout(150);
  console.log('  typing filters:', await p.textContent('#task-count-pill'));
  await p.reload(); await p.waitForTimeout(150);
  console.log('  after reload, kept search shows its bar:', !(await p.$eval('#search-bar', e => e.hidden)), JSON.stringify(await p.inputValue('#search-input')));
  await p.tap('#search-clear'); await p.waitForTimeout(100);
  console.log('  ✕ clears + closes:', await p.$eval('#search-bar', e => e.hidden), '|', await p.textContent('#task-count-pill'));
  await p.tap('#btn-search-toggle'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  console.log('  Esc closes:', await p.$eval('#search-bar', e => e.hidden));
  await p.tap('#btn-toggle-drawer'); console.log('  Filters opens drawer:', await p.$eval('#filter-drawer', e => e.classList.contains('open'))); await p.tap('#btn-toggle-drawer');
  // 2. priority group
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  console.log('2 Priority rows shown:', await p.$$eval('#prio-lane .task-row', r => r.length), '|', await p.textContent('#prio-lane .prio-more'), '| hint:', !!(await p.$('.prio-hint')));
  await p.tap('#prio-lane .prio-more'); console.log('  expanded rows:', await p.$$eval('#prio-lane .task-row', r => r.length), '| hint:', !!(await p.$('.prio-hint')));
  await p.tap('#prio-lane .prio-more'); await p.tap('#mode-plan'); await p.waitForTimeout(150);
  // 3. chips on every row
  console.log('3 chips per row:', await p.$$eval('#task-output .task-row', r => r.map(x => x.querySelector('.task-title-btn').textContent.slice(0, 10) + ':[' + [...x.querySelectorAll('[data-quick]')].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join(', ') + ']').join(' ')));
  // set due on Weekly Training (no due? it has one) -> use "Creator" change due; and set due on a task with none
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks.find(t => t.title === 'Creator & Team Check-ins').dueDate = ''; s.tasks.find(t => t.title === 'Creator & Team Check-ins').startDate = '2026-12-12'; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(150);
  const pickDate = async (t, v) => { await p.tap(`${row(t)} [data-quick="due"]`); await p.waitForTimeout(80);
    return p.evaluate(([v, t]) => { const r = [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent === t); const i = r && r.querySelector('[data-quick="due"] input[type=date]'); if (!i) return 'no picker'; i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; }, [v, t]); };
  console.log('  due chip opens picker:', await pickDate('Creator & Team Check-ins', '2026-12-20'), '->', (await task('Creator & Team Check-ins')).dueDate, '|', await p.textContent('#toast'), '| drilled in:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  await pickDate('Creator & Team Check-ins', '2026-12-11');
  console.log('  due before start refused:', (await task('Creator & Team Check-ins')).dueDate, '|', await p.textContent('#toast'));
  // estimate menu
  await p.tap(`${row('Creator & Team Check-ins')} [data-quick="est"]`); await p.waitForTimeout(100);
  console.log('  estimate menu:', await p.$eval('.est-menu', m => m.textContent.replace(/\s+/g, ' ').trim()));
  await p.locator('.est-menu').screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/q-2.png') + '' });
  await p.tap('.est-menu .tag-pill:text-is("1h")'); await p.waitForTimeout(150);
  console.log('  picked 1h ->', (await task('Creator & Team Check-ins')).estimateMin, '| chip:', await p.$eval(`${row('Creator & Team Check-ins')} [data-quick="est"]`, e => e.textContent.trim()));
  await p.tap(`${row('Creator & Team Check-ins')} [data-quick="est"]`); await p.fill('.est-menu .est-custom input', '1h 15m'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  console.log('  typed 1h 15m ->', (await task('Creator & Team Check-ins')).estimateMin);
  await p.tap(`${row('Creator & Team Check-ins')} [data-quick="est"]`); await p.tap('.est-menu >> text=Clear estimate'); await p.waitForTimeout(150);
  console.log('  cleared ->', (await task('Creator & Team Check-ins')).estimateMin, '| chip:', await p.$eval(`${row('Creator & Team Check-ins')} [data-quick="est"]`, e => e.textContent.trim()));
  // parent with calculated total
  await p.tap(`${row('Launch TreeFlow v1 Release')} [data-quick="est"]`); await p.waitForTimeout(100);
  console.log('  parent menu head:', await p.$eval('.est-menu .prio-menu-head', e => e.textContent));
  await p.keyboard.press('Escape');
  // title tap still opens the task; long press on chip doesn't start a drag
  await p.tap(`${row('Weekly Training & Meal Prep')} .task-title-btn`); await p.waitForTimeout(150);
  console.log('  title tap opens task:', await p.$eval('#focus-bar', e => e.classList.contains('active')));
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(150);
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/q-3.png') + '', clip: { x: 0, y: 0, width: 390, height: 664 } });
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
