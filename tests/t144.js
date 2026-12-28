// After Create: the parent's page opens in a dialog box, scrolled to the new task; closing brings the screen back.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => {
    const d = new Date(), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const s = window.TreeFlowApp.getState(); const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, estimateMin: 30, dueDate: iso });
    s.tasks = [T('a', 'App dev', null), T('n', 'Local notification', 'a')]; s.promptTimeTag = false;
    for (let i = 0; i < 12; i++) s.tasks.push(T('k' + i, 'Known bug ' + i, 'n'), T('m' + i, 'Main task ' + i, null));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  await p.tap('#views-bar .view-chip:has-text("Deadlines")'); await p.waitForTimeout(250);
  const S = () => p.evaluate(() => { const s = window.TreeFlowApp.getState(); return { f: s.focusedTaskId, v: s.activeViewId, sort: s.sortBy, box: !!s.boxReturn, pf: s.personFilter, tree: s.treeForTaskId || null }; });
  const add = async (name, place, extra) => { await p.evaluate(() => document.getElementById('fab-add-task').click()); await p.waitForTimeout(250); await p.fill('#task-title-input', name);
    if (place) { await p.tap('#loc-trigger'); await p.waitForTimeout(120); if (place !== 'Top level') await p.fill('#loc-dd-search', place); await p.waitForTimeout(100); await p.locator('#loc-dd-list .loc-opt-name', { hasText: new RegExp(`^${place}$`) }).first().tap(); await p.waitForTimeout(150); }
    if (extra) await extra(); await p.tap('#btn-save-task'); await p.waitForTimeout(400); };
  const box = () => p.isVisible('.tbx-frame');
  const seen = (name) => p.evaluate((name) => { const f = document.querySelector('.tbx-frame'), b = f ? f.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    const t = [...document.querySelectorAll('#task-output .task-title-btn')].find(e => e.textContent.trim() === name && e.offsetParent); if (!t) return 'no row';
    const r = t.closest('.task-row').getBoundingClientRect(); if (r.top < b.top + (f ? 46 : 0) || r.bottom > b.bottom) return 'out of view';
    if (!t.closest('.task-row').classList.contains('reveal-flash')) return 'not lit';
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t.closest('.task-row').contains(hit) ? 'ok' : 'covered by ' + hit.className; }, name);
  await p.evaluate(() => { window.TreeFlowApp.getState().sortBy = 'title'; window.TreeFlowApp.render(); window.scrollTo(0, 500); }); await p.waitForTimeout(200);
  const before = await S(), y = await p.evaluate(() => window.scrollY);
  await add('Sound not playing in chat', 'Local notification');
  let s = await S();
  ok(await box() && s.f === 'n' && s.v === 'view-tree', "box with the parent's page, not the new task's: " + s.f);
  ok(await p.textContent('#focused-root-container').then(t => t.includes('Local notification')), 'the existing task page is what shows');
  ok(await seen('Sound not playing in chat') === 'ok', 'scrolled to the new task, lit up: ' + await seen('Sound not playing in chat'));
  ok((await p.textContent('#tbx-title')).trim() === '✓ Added to Local notification' && !(await p.isVisible('.toast.show')), 'title says so, no second message');
  const g = await p.evaluate(() => { const f = document.querySelector('.tbx-frame').getBoundingClientRect(), r = document.querySelector('#task-output .task-row').getBoundingClientRect(); return f.left >= 8 && f.right <= innerWidth - 8 && r.left >= f.left && r.right <= f.right && document.documentElement.scrollWidth <= innerWidth; });
  ok(g, 'the page fits inside the box');
  ok(!(await p.isVisible('.top-chrome')) && await p.isVisible('#fab-add-task') && await p.isVisible('.inspect-fab'), 'no app bar inside; Add Task and the inspector stay');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/task-box.png') });
  // It's the real page: tick a task, go inside one and back
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150);
  await p.locator('#task-output .task-title-btn', { hasText: /^Known bug 0$/ }).tap(); await p.waitForTimeout(300);
  ok((await S()).f === 'k0' && await box(), 'a task inside it opens in the box');
  await p.locator('#btn-focus-back:visible, #focused-root-container button[aria-label="Back"]:visible').first().tap(); await p.waitForTimeout(300); ok((await S()).f === 'n' && await box(), 'back arrow: the parent again');
  // Close: everything as it was
  await p.tap('.tbx-close'); await p.waitForTimeout(300); s = await S();
  ok(!(await box()) && !s.box && s.f === before.f && s.v === before.v && s.sort === 'title' && s.tree === before.tree, 'closed: same screen, view and sorting');
  ok(Math.abs(await p.evaluate(() => window.scrollY) - y) < 3, 'and same scroll position');
  // Tap outside
  await add('Second', 'App dev'); ok(await box() && (await S()).f === 'a', 'another place'); await p.touchscreen.tap(190, 20); await p.waitForTimeout(300); ok(!(await box()) && (await S()).f === before.f, 'a tap outside closes it');
  // Adding from inside the box, into one of its tasks
  await add('Third', 'Local notification'); await p.evaluate(() => { const r = document.querySelector('#task-output .task-row[data-task-id="k2"]'); r.scrollIntoView({ block: 'center' }); r.querySelector('[aria-label="Add subtask"]').click(); }); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Under two'); await p.tap('#btn-save-task'); await p.waitForTimeout(400);
  ok(await box() && (await S()).f === 'k2' && await seen('Under two') === 'ok', "added from inside: that parent's page, still one box: " + (await S()).f + ' ' + await seen('Under two'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok(!(await box()) && (await S()).v === before.v, 'Escape closes it');
  // Subtasks typed with it
  await add('With kids', 'Local notification', async () => { await p.tap('#btn-add-subrow'); await p.waitForTimeout(100); await p.keyboard.type('Kid one'); });
  ok(/1 subtask/.test(await p.textContent('#tbx-title')) && await p.locator('#task-output .task-title-btn', { hasText: /^Kid one$/ }).isVisible(), 'its subtasks show open beneath it');
  // The app closes while the box is open
  await p.reload(); await p.waitForTimeout(400); s = await S(); ok(!(await box()) && !s.box && !s.f, 'reload with the box open: back on a normal screen');
  // Top level, from inside a task
  await p.tap('#mode-plan'); await p.waitForTimeout(200); await p.locator('#task-output .task-title-btn', { hasText: /^App dev$/ }).first().tap(); await p.waitForTimeout(250);
  await add('Brand new', 'Top level'); ok(await box() && !(await S()).f && await seen('Brand new') === 'ok', 'Top level: the main list, at the new task: ' + await seen('Brand new'));
  await p.tap('.tbx-close'); await p.waitForTimeout(300); ok((await S()).f === 'a' && (await S()).v === 'view-all', 'closed: back inside the task, in Plan');
  // Already there
  await add('Right here'); ok(!(await box()) && await seen('Right here') === 'ok' && await p.isVisible('.toast.show'), 'already on that page: no box, just scrolls and lights up: ' + await seen('Right here'));
  // From Activity
  await p.tap('#mode-recent').catch(() => {}); await p.evaluate(() => { window.scrollTo(0, 0); }); await p.waitForTimeout(200); await p.tap('#mode-recent'); await p.waitForTimeout(250);
  const act = (await S()).v; await add('From activity', 'App dev'); ok(await box() && await seen('From activity') === 'ok', 'from Activity: box too'); await p.tap('.tbx-close'); await p.waitForTimeout(300); ok((await S()).v === act && act === 'view-recent', 'and back to Activity');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
