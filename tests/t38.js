const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  // a saved view of my own, from an older setup that had the lane off
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.views.push({ id: 'v-mine', name: 'Errands', builtin: false, groupByPrimary: 'none', groupBySecondary: 'none', sortBy: 'manual', showCompleted: true, includeSubtasks: true, flatView: true, showPriorityLane: false, selectedTagIds: ['c-errand'] });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(150);
  const goView = async (v) => {
    if (v === 'Plan') return p.tap('#mode-plan');
    if (v === 'Recent') return p.tap('#mode-recent');
    if (await p.$eval('#subviews-row', e => e.hidden)) await p.tap('#mode-execute');
    return p.tap(`#views-bar .view-chip:has-text("${v}")`);
  };
  const ALL_VIEWS = async () => ['Plan', 'Recent', ...(await (async () => { await p.tap('#mode-execute'); return p.$$eval('#views-bar .view-chip', c => c.map(x => x.textContent.replace('×', ''))); })())];
  const lane = () => p.evaluate(() => { const l = document.getElementById('prio-lane'); return l ? [...l.querySelectorAll('.task-row .task-title-btn')].map(x => x.textContent.slice(0, 16)).join(' / ') || '(empty)' : 'NO PRIORITY GROUP'; });
  const views = await ALL_VIEWS();
  for (const v of views) {
    await goView(v); await p.waitForTimeout(150);
    const first = await p.evaluate(() => document.querySelector('#task-output > *')?.id || document.querySelector('#task-output > *')?.className);
    console.log(`${v.padEnd(10)} lane: ${await lane()}   | first block: ${first}`);
  }
  // drill-down
  await goView('Plan'); await p.waitForTimeout(100);
  await p.tap('.task-title-btn:text-is("Weekly Training & Meal Prep")'); await p.waitForTimeout(150);
  console.log('drilled into Weekly Training: lane:', await lane());
  await p.tap('#breadcrumbs .crumb-btn >> nth=0'); await p.waitForTimeout(150);
  // badge jump stays in the current view
  await goView('Deadlines'); await p.waitForTimeout(150);
  const sec = p.locator('#task-output > .group-section:has(.prio-badge.mini-badge-link)').first();
  if (await sec.locator('.group-body.collapsed').count()) await sec.locator('.group-header').click();
  await sec.locator('.prio-badge.mini-badge-link').first().click(); await p.waitForTimeout(500);
  console.log('badge jump in Deadlines -> still in:', await p.textContent('#active-view-heading'), '| flashed:', await p.$eval('#prio-lane .reveal-flash .task-title-btn', e => e.textContent).catch(() => 'none'));
  // Filters no longer has the checkbox
  await p.tap('#btn-toggle-drawer'); console.log('Filters options:', await p.$$eval('#filter-drawer .check-label', e => e.map(x => x.textContent.trim()).join(' | ')));
  await p.tap('#btn-toggle-drawer');
  await p.evaluate(() => window.scrollTo(0, 0)); await goView('Plan'); await p.waitForTimeout(150);
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/lane-plan.png') + '' });
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
