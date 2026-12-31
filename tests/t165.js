// The opened task's card shows the same chips as its row, and they can be changed there.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  for (const width of [390, 320]) {
    const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark', viewport: { width, height: 664 } })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; s.statusList = [{ id: 'open', name: 'Open', color: '#888888' }, { id: 'doing', name: 'In progress', color: '#3b82f6' }, { id: 'closed', name: 'Closed', color: '#22c55e' }]; let n = 0; const day = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString('en-CA'); }; const T = (id, parentId, x) => Object.assign({ id, title: id, parentId, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n }, x);
      s.tasks = [T('Full', null, { dueDate: day(-1), prioRank: 1, isGoal: true, repeatDays: [1, 3], startDate: day(-3), status: 'doing' }), T('kid', 'Full', { estimateMin: 75 }), T('Bare', null), T('Today', null, { dueDate: day(0) }), T('Folder', null, { isFolder: true }), T('in', 'Folder')]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(300);
    const go = async (id) => { await p.evaluate((id) => { window.TreeFlowApp.getState().focusedTaskId = id; window.TreeFlowApp.render(); }, id); await p.waitForTimeout(150); }, chips = () => p.$$eval('.focused-root-chips > *', e => e.map(x => x.textContent.trim()).join('|')), shot = (n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/t165-' + n + '-' + width + '.png') });
    await go('Full'); const c = await chips(); ok(await p.$eval('.focused-root-title', e => /🎯/.test(getComputedStyle(e, '::before').content)), 'the goal icon before its title'); ok(/^In progress\|★ Do now\|Due .*\|↻ /.test(c), width + ': all of them, in order: ' + c); ok(await p.locator('.focused-root-chips .overdue').count() === 1, 'overdue in red'); ok((await p.innerText('.focused-root-card')).match(/Due /g).length === 1 && /pending/.test(await p.innerText('.focused-root-card')), 'due only once, the count still there'); await shot('full');
    ok(await p.evaluate(() => { const c = document.querySelector('.focused-root-card').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.focused-root-card .mini-badge')].every(x => x.getBoundingClientRect().right <= c.right); }), 'fits');
    if (width === 320) continue;
    await go('Bare'); ok(await chips() === 'Open|＋ Due', 'nothing set: Open and + Due (no person without a team): ' + await chips()); await shot('bare');
    await p.tap('.focused-root-chips [data-quick="due"]'); await p.waitForTimeout(250); ok(await p.isVisible('#dates-backdrop'), 'tapping opens the dates'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    await go('Today'); ok(await p.locator('.focused-root-chips .due-soon').count() === 1, 'due today in amber'); await go('Folder'); ok(await chips() === '' && /Folder/.test(await p.innerText('.focused-root-meta')), 'a folder: no dates or status');
    await go('Bare'); await p.tap('#focused-root-check'); await p.waitForTimeout(250); const opt = p.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'In progress' }).first(); ok(await opt.count() === 1, 'status picker'); await opt.tap(); await p.waitForTimeout(300); ok(/progress/i.test((await chips()).split('|')[0]), 'status first, once set: ' + await chips());
    await p.tap('.focused-root-chips [data-quick="status"]'); await p.waitForTimeout(250); ok(await opt.count() === 1, 'the chip opens the same picker');
  }
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
