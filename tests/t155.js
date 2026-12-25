// Wide screens: slim top, one-line rows, Priority and Goals in a left column, Add Task in the middle. Phones stay as they were.
const { chromium, devices } = require('./with-priority');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let fails = 0; const errs = [];
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (opts) => {
    const p = await (await b.newContext({ colorScheme: 'dark', ...opts })).newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => {
      const s = window.TreeFlowApp.getState(), today = new Date().toLocaleDateString('en-CA'); s.promptTimeTag = false; let n = 0;
      const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1 }, x);
      s.tasks = [T('w', 'App dev'), T('g', 'Launch', { parentId: 'w', isGoal: true }), T('pg', 'Tasks page', { parentId: 'g' }), T('a', 'Points animation', { parentId: 'pg', dueDate: today, estimateMin: 60, status: 'planning', prioRank: 1 }), T('b', 'Second', { dueDate: today, prioRank: 2 })];
      for (let i = 0; i < 30; i++) s.tasks.push(T('x' + i, 'Filler ' + i, { dueDate: today }));
      s.views.forEach(v => { if (v.name === 'Timeline') { v.groupBySecondary = 'none'; v.showTotal = true; } });
      localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
    });
    await p.reload(); await p.waitForTimeout(250); await p.click('#mode-execute'); await p.waitForTimeout(250);
    return p;
  };
  const box = (p, q) => p.evaluate(q => { const e = document.querySelector(q), r = e && e.getBoundingClientRect(); return r && { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height, cy: r.top + r.height / 2 }; }, q);
  const noSide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const cls = (p) => p.evaluate(() => ['desk', 'wide'].filter(c => document.body.classList.contains(c)).join(' '));
  const A = '.group-section:not(.extra-group) .task-row[data-task-id="a"]';

  // Phone, also on its side
  const ph = await start({ ...devices['iPhone 13'] });
  ok(await cls(ph) === '' && !(await ph.$('.col-side')), 'phone: no wide layout');
  ok((await box(ph, A + ' .task-meta-line')).t >= (await box(ph, A + ' .task-title-btn')).b - 1, 'phone: chips under the name');
  const lines = await ph.$$eval(A + ' .row-path', e => e.map(x => Math.round(x.getBoundingClientRect().top)));
  ok(lines.length === 3 && lines[0] < lines[1] && lines[1] < lines[2], 'phone: path, goal and page on lines of their own');
  await ph.click('#fab-add-task'); await ph.waitForTimeout(350); ok(Math.round((await box(ph, '#task-sheet')).b) === await ph.evaluate(() => innerHeight), 'phone: Add Task at the bottom');
  await ph.setViewportSize({ width: 900, height: 390 }); await ph.waitForTimeout(150); ok(await cls(ph) === '', 'a phone on its side stays a phone');

  // Desktop
  const p = await start({ viewport: { width: 1440, height: 900 } });
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/desktop-execute.png') });
  ok(await cls(p) === 'desk wide' && await noSide(p), 'desktop layout, nothing sticks out sideways');
  const side = await box(p, '.col-side'), main = await box(p, '.col-main');
  ok(side.r < main.l && Math.abs(side.t - main.t) < 2, `two columns: ${Math.round(side.w)} and ${Math.round(main.w)}`);
  ok(await p.evaluate(() => !!document.querySelector('.col-side #prio-lane') && !!document.querySelector('.col-side [data-group-id="goals"]') && !!document.querySelector('.col-main .list-end-actions #btn-add-view-group') && !document.querySelector('.col-main .extra-group')), 'Priority and Goals on the left, Add group at the end of the list');
  const t = await box(p, A + ' .task-title-btn'), m = await box(p, A + ' .task-meta-line'), row = await box(p, A);
  ok(m.l > t.l + 200 && Math.abs(m.cy - row.cy) < 3, 'chips to the right of the name, in the middle of the row');
  ok(new Set(await p.$$eval(A + ' .row-path', e => e.map(x => Math.round((x.getBoundingClientRect().top + x.getBoundingClientRect().bottom) / 2 / 3)))).size === 1, 'the path on one line');
  const tops = []; for (const q of ['.brand-mark', '#mode-execute', '#btn-more']) tops.push((await box(p, q)).cy); ok(Math.max(...tops) - Math.min(...tops) < 3, 'logo, tabs and icons on one row');
  const r2 = []; for (const q of ['#views-bar .view-chip', '#task-count-pill', '#btn-save-view', '#btn-expand-collapse-all']) r2.push(await box(p, q)); ok(Math.max(...r2.map(x => x.cy)) - Math.min(...r2.map(x => x.cy)) < 4 && r2.every((x, i) => !i || x.l > r2[i - 1].r), 'views, total, Save View and the buttons on the next');
  await p.mouse.move(900, 500); await p.mouse.wheel(0, 700); await p.waitForTimeout(600);
  ok(await p.evaluate(() => scrollY > 400) && (await box(p, '#prio-lane')).t < 30 && (await box(p, '#prio-lane')).t >= 0, 'the left column stays while scrolling');
  await p.mouse.wheel(0, -100); await p.waitForTimeout(600); ok((await box(p, '#prio-lane')).t >= (await box(p, '#top-chrome')).b - 2, 'and is not under the top when that comes back');
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
  await p.click('.col-side [data-group-id="goals"] .group-header'); await p.waitForTimeout(150); ok(await p.isVisible('.col-side .group-body.collapsed') === false && await p.locator('.col-side .group-body.collapsed').count() === 1, 'Goals still folds');
  await p.click('#fab-add-task'); await p.waitForTimeout(350); const sh = await box(p, '#task-sheet'); ok(Math.abs(sh.cy - 450) < 3 && Math.abs((sh.l + sh.r) / 2 - 720) < 9, 'Add Task in the middle');
  await p.fill('#task-title-input', 'Made here'); await p.press('#task-title-input', 'Enter'); await p.waitForTimeout(500);
  ok(await p.isVisible('.tbx-close') && await cls(p) === '' && !(await p.isVisible('#task-sheet')), 'the box after Create keeps its narrow layout');
  await p.click('.tbx-close'); await p.waitForTimeout(250); ok(await cls(p) === 'desk wide' && !!(await p.$('.col-side')), 'closing it brings the columns back');
  await p.click('.col-side .task-row[data-task-id="a"] .row-goal button'); await p.waitForTimeout(250); ok(!(await p.$('.col-side')) && await noSide(p), 'inside a task: full width');
  await p.click('#mode-plan'); await p.waitForTimeout(200); ok(!(await p.$('.col-side')), 'Plan: full width');
  await p.click('#mode-execute'); await p.waitForTimeout(200); if (!(await p.$('.col-side'))) { while (await p.isVisible('#btn-focus-back')) { await p.click('#btn-focus-back'); await p.waitForTimeout(150); } }
  await p.setViewportSize({ width: 900, height: 900 }); await p.waitForTimeout(250);
  ok(await cls(p) === 'desk' && !(await p.$('.col-side')) && await p.evaluate(() => !!document.querySelector('#task-output > #prio-lane')) && await noSide(p), 'a smaller window: one column, at once');
  await p.setViewportSize({ width: 500, height: 900 }); await p.waitForTimeout(250); ok(await cls(p) === '' && await noSide(p), 'a very narrow window: the phone layout');
  ok(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
