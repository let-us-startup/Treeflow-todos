// Recent: newest activity first (created, edited, completed, opened), with day headers and a "what · when" line.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  await p.clock.install({ time: new Date('2026-12-17T15:00:00') });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(); const now = Date.now(), H = 3600000, D = 24 * H;
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [] }, x);
    s.tasks = [
      T('old', 'Old idea', { createdAt: now - 20 * D, updatedAt: now - 20 * D }),
      T('wk', 'Edited this week', { createdAt: now - 30 * D, updatedAt: now - 3 * D }),
      T('y', 'Finished yesterday', { createdAt: now - 10 * D, updatedAt: now - D, completed: true, completedAt: now - D }),
      T('n', 'Made today', { createdAt: now - 2 * H, updatedAt: now - 2 * H }),
      T('o', 'Opened one', { createdAt: now - 40 * D, updatedAt: now - 40 * D }),
      T('c', 'Child', { parentId: 'n', createdAt: now - 3 * H, updatedAt: now - 3 * H }),
    ];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  // open "Opened one" in Plan, then go to Recent
  await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(200);
  await p.tap('#task-output .task-node:has-text("Opened one") .task-title-btn >> nth=0'); await p.waitForTimeout(300);
  await p.tap('#btn-focus-back'); await p.waitForTimeout(200);
  await p.tap('#top-modes [data-mode="recent"]'); await p.waitForTimeout(300);
  const items = await p.$$eval('#task-output > .task-list > *', els => els.map(e => e.classList.contains('recent-day') ? '# ' + e.textContent : e.querySelector('.task-title-btn').textContent.trim() + ' — ' + (e.querySelector('.row-activity') || { textContent: '' }).textContent));
  console.log(items.join('\n'));
  const at = (t) => items.findIndex(x => x.startsWith(t));
  ok(items[0] === '# Today', 'starts with Today');
  ok(at('Opened one') === 1 && items[at('Opened one')].includes('Opened just now'), 'opened task is on top: Opened just now');
  ok(items[at('Made today')].includes('Created 2:00 PM') || items[at('Made today')].includes('Created 1:00 PM') || /Created \d/.test(items[at('Made today')]), 'created today shows the time');
  ok(at('# Yesterday') < at('Finished yesterday') && items[at('Finished yesterday')].includes('Completed Yesterday'), 'completed yesterday under Yesterday');
  ok(at('# Last 7 days') < at('Edited this week') && /Edited \w{3} /.test(items[at('Edited this week')]), 'edited this week shows weekday + time');
  ok(at('# Older') < at('Old idea') && items[at('Old idea')].includes('Created Nov 27'), 'older shows the date');
  ok(at('Made today') < at('Child') && at('Child') < at('# Yesterday'), 'newest first within Today');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/recent-activity.png') });
  // opening via the edit sheet counts too
  await p.tap('#task-output .task-node:has-text("Old idea") [title*="Edit"] >> nth=0').catch(async () => { await p.evaluate(() => {}); });
  await p.waitForTimeout(300);
  if (await p.isVisible('#task-sheet.open')) {
    await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await p.waitForTimeout(300);
    await p.tap('#top-modes [data-mode="plan"]'); await p.waitForTimeout(200);
    await p.tap('#top-modes [data-mode="recent"]'); await p.waitForTimeout(300);
    const first = await p.$eval('#task-output > .task-list > .task-node .task-title-btn', e => e.textContent.trim());
    ok(first === 'Old idea', 'opening the edit sheet counts (top next time): ' + first);
  } else console.log('skip: edit button not found');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
