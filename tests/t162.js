// ✕ on the suggested place: hides the suggestions for this task only.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (opts) => { const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark', ...opts })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, parentId) => ({ id, title: id, parentId, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n });
      s.tasks = [T('Funding financial', null), T('Start-up registration', 'Funding financial'), T('Send remaining docs to ca', 'Start-up registration'), T('Prep these', 'Send remaining docs to ca'), T('Prep food', null), T('Garden', null)]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(300); await p.tap('#mode-plan'); await p.waitForTimeout(150); await p.tap('#fab-add-task'); await p.waitForTimeout(300); return p; };
  const type = async (p, t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(300); };
  for (const width of [390, 320]) {
    const p = await start({ viewport: { width, height: 664 } }); await type(p, 'Prep these papers');
    ok(await p.isVisible('#loc-best') && await p.isVisible('#loc-no'), width + ': suggestion with a cross'); await p.screenshot({ path: path.resolve(__dirname, `../screenshots/t162-${width}.png`) });
    const g = await p.evaluate(() => { const q = (i) => document.getElementById(i).getBoundingClientRect(), x = q('loc-no'); return { right: Math.round(x.right - q('loc-tree').right), above: x.bottom <= q('loc-tree').top + 1, w: x.width, over: document.getElementById('task-form').scrollWidth - document.getElementById('task-form').clientWidth }; }); ok(g.right === 0 && g.above && g.w >= 40 && g.over <= 0, 'above the lines at the right, nothing cut off ' + JSON.stringify(g));
    if (width === 320) continue;
    const at = await p.innerText('#loc-trigger-text'); await p.tap('#loc-no'); await p.waitForTimeout(300);
    ok(!(await p.isVisible('#loc-suggest')) && await p.inputValue('#task-title-input') === 'Prep these papers' && await p.innerText('#loc-trigger-text') === at, 'hidden; name and place stay'); ok(await p.evaluate(() => document.activeElement.id === 'task-title-input'), 'keyboard stays');
    await type(p, 'Garden work'); ok(!(await p.isVisible('#loc-suggest')), 'still hidden while typing on'); await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t162-after.png') });
    await p.tap('#loc-trigger'); await p.waitForTimeout(200); ok(await p.isVisible('#loc-dropdown'), 'the place can still be picked by hand'); await p.tap('#loc-trigger'); await p.waitForTimeout(150);
    await p.tap('#btn-save-task'); await p.waitForTimeout(500); if (await p.$('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(300); } await p.tap('#fab-add-task'); await p.waitForTimeout(300); await type(p, 'Prep these again'); ok(await p.isVisible('#loc-best') && await p.isVisible('#loc-no'), 'the next task: suggestions again');
    await p.tap('#loc-best'); await p.waitForTimeout(300); ok(/(^|›)Prep these$/.test(await p.textContent('#loc-trigger-text')) && !(await p.isVisible('#loc-suggest')), 'tapping the place picks it, the list goes away');
  }
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
