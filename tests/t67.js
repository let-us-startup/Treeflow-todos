// Task timer: start from the estimate menu / card, countdown, pause, reload, ring, keep going, stop, switch, mark done.
const { chromium, devices } = require('playwright');
const path = require('path');
const APP = 'file://' + path.resolve(__dirname, '../public/index.html');
const SHOT = (n) => path.resolve(__dirname, '../screenshots/' + n);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    window.__chimes = 0; window.__vib = [];
    navigator.vibrate = (p) => { window.__vib.push(p); return true; };
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { const o = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__chimes++; return o.call(this); }; }
  });
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-12-11T09:00:00') });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    const T = (id, title, parentId, extra = {}) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: Date.now() - 1e5 + id.charCodeAt(0), dueDate: '', ...extra });
    s.tasks = [T('w', 'Write spec', null, { estimateMin: 30 }), T('P', 'Parent', null), T('p1', 'Kid one', 'P', { estimateMin: 20 }), T('p2', 'Kid two', 'P', { estimateMin: 25 }), T('n', 'No estimate', null)];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(200);
  const bar = async () => p.evaluate(() => { const b = document.getElementById('timer-bar'); return b.hidden ? '(hidden)' : `${document.getElementById('tb-time').textContent} | ${document.getElementById('tb-title').textContent} | ${document.getElementById('tb-sub').textContent} | ${b.className}`; });
  const dlg = async () => p.evaluate(() => { const d = document.getElementById('timer-dialog'); return d.classList.contains('open') ? `${document.getElementById('td-title').textContent} — ${document.getElementById('td-text').textContent} [${[...d.querySelectorAll('#td-actions button')].map(x => x.textContent).join(', ')}]` : '(closed)'; });
  const row = (t) => `#task-output .task-row:has(.task-title-btn:text-is("${t}"))`;

  // 1. Start from the estimate menu
  await p.tap(row('Write spec') + ' [data-quick="est"]'); await p.waitForTimeout(100);
  console.log('menu start button:', await p.textContent('.est-menu .est-start'));
  await p.tap('.est-menu .est-start'); await p.waitForTimeout(150);
  console.log('started:', await bar());
  await p.clock.runFor('10:00'); console.log('after 10m:', await bar());
  await p.tap('#tb-pause'); await p.clock.runFor('05:00'); console.log('paused 5m:', await bar());
  await p.tap('#tb-pause'); await p.clock.runFor('00:30'); console.log('resumed 30s:', await bar());
  await p.screenshot({ path: SHOT('timer-bar.png') });
  // 2. Survives reload
  await p.reload(); await p.waitForTimeout(300); console.log('after reload:', await bar());
  // 3. Time's up rings
  await p.clock.runFor('19:40'); await p.waitForTimeout(100);
  console.log('time up bar:', await bar());
  console.log('dialog:', await dlg());
  await p.clock.runFor('00:05');
  console.log('chime notes so far:', await p.evaluate(() => window.__chimes), '| vibrate calls:', await p.evaluate(() => window.__vib.length));
  await p.screenshot({ path: SHOT('timer-timeup.png') });
  // 4. Keep going -> overtime
  await p.click('#td-actions button:text-is("Keep going")'); await p.clock.runFor('02:00');
  console.log('overtime:', await bar(), '| dialog', await dlg());
  const chimesAfter = await p.evaluate(() => window.__chimes); await p.clock.runFor('00:10');
  console.log('ringing stopped:', chimesAfter === await p.evaluate(() => window.__chimes));
  // 5. Stop -> time logged on the task
  await p.tap('#tb-stop'); await p.waitForTimeout(100);
  console.log('stopped:', await bar(), '| spentMs(min):', await p.evaluate(() => Math.round(JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.id === 'w').spentMs / 60000)));
  await p.tap('.task-title-btn:text-is("Write spec")'); await p.waitForTimeout(150);
  console.log('card meta:', await p.$$eval('.focused-root-meta .mini-badge', e => e.map(x => x.textContent.trim()).join(' | ')), '| card btn:', await p.textContent('#focused-root-timer-btn'));
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(100);
  // 6. No estimate -> pick a time (from the card)
  await p.tap('.task-title-btn:text-is("No estimate")'); await p.waitForTimeout(150);
  await p.tap('#focused-root-timer-btn'); await p.waitForTimeout(100);
  console.log('pick dialog:', await dlg());
  await p.click('#td-actions button:text-is("25m")'); await p.waitForTimeout(100);
  console.log('picked:', await bar(), '| card btn:', await p.textContent('#focused-root-timer-btn'));
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(100);
  // 7. Parent uses subtasks' time left; switching asks first
  await p.tap(row('Parent') + ' [data-quick="est"]'); await p.waitForTimeout(100);
  console.log('parent menu:', await p.textContent('.est-menu .est-start'));
  await p.tap('.est-menu .est-start'); await p.waitForTimeout(100);
  console.log('switch dialog:', await dlg());
  await p.click('#td-actions button:text-is("Switch")'); await p.waitForTimeout(100);
  console.log('switched:', await bar());
  // 8. Ring again, then Mark done
  await p.clock.runFor('45:01'); await p.waitForTimeout(100);
  await p.click('#td-actions button:has-text("Mark done")'); await p.waitForTimeout(150);
  console.log('after done:', await bar(), '| Parent completed:', await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.id === 'P').completed), '| toast:', await p.textContent('#toast'));
  console.log('"No estimate" got time:', await p.evaluate(() => Math.round((JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.find(t => t.id === 'n').spentMs || 0) / 1000) + 's'));
  console.log('keep-awake menu item:', await p.textContent('#btn-timer-awake'));
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
