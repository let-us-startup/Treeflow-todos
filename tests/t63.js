const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    const T = (id, title, parentId, extra = {}) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: Date.now() - 1e5 + id.charCodeAt(0), dueDate: '', ...extra });
    s.tasks = [T('P', 'Big project', null, { estimateMin: 120 }), T('a', 'A', 'P', { estimateMin: 60 }), T('b', 'B', 'P', { estimateMin: 60, completed: true }), T('c', 'C', 'P'),
      T('d', 'D', 'c', { estimateMin: 120 }), T('e', 'E', 'c', { estimateMin: 60 }), T('f', 'F', 'c'), T('g', 'G', 'P'), T('Q', 'Small project', null), T('q1', 'q1', 'Q', { estimateMin: 30, completed: true }), T('q2', 'q2', 'Q', { estimateMin: 15 })];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(150);
  console.log('empty estimate chip text:', JSON.stringify(await p.$eval('#task-output .task-row:has(.task-title-btn:text-is("G")) [data-quick="est"]', e => e.textContent)), '| label:', await p.$eval('#task-output .task-row:has(.task-title-btn:text-is("G")) [data-quick="est"]', e => e.getAttribute('aria-label')));
  for (const t of ['Big project', 'Small project', 'A']) {
    await p.tap(`.task-title-btn:text-is("${t}")`); await p.waitForTimeout(150);
    console.log(`card "${t}":`, await p.$$eval('.focused-root-meta .mini-badge.est', e => e.map(x => x.textContent.trim()).join('  |  ') || '(none)'));
    if (t === 'Big project') await p.locator('.focused-root-card').screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/card-est.png') + '' });
    await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(150);
  }
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
