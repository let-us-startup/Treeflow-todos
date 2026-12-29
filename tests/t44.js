const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  await p.evaluate((d) => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    s.tasks = [
      { id: 'a', title: 'Range 30m', startDate: d.m1, dueDate: d.p5, tagIds: [], estimateMin: 30 },
      { id: 'b', title: 'Today 5m', dueDate: d.p0, tagIds: [], estimateMin: 5 },
      { id: 'c', title: 'Today no time', dueDate: d.p0, tagIds: [] },
      { id: 'd', title: 'Tomorrow 2h', dueDate: d.p1, tagIds: [], estimateMin: 120 },
      { id: 'e', title: 'Overdue 30m', dueDate: d.m2, tagIds: [], estimateMin: 30 }
    ].map((t, i) => ({ parentId: null, completed: false, createdAt: Date.now() - (10 - i) * 1000, startDate: '', ...t }));
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }, { m1: iso(-1), p5: iso(5), p0: iso(0), p1: iso(1), m2: iso(-2) });
  await p.reload(); await p.waitForTimeout(150);
  const tree = () => p.evaluate(() => [...document.querySelectorAll('#task-output > .group-section:not(.extra-group)')].map(sec => {
    const h = sec.querySelector(':scope > .group-head-row .group-header').textContent.replace(/\s+/g, ' ').trim();
    const closed = sec.querySelector(':scope > .group-body.collapsed') ? ' [closed]' : '';
    const subs = [...sec.querySelectorAll(':scope > .group-body > .group-section')].map(ss => {
      const sh = ss.querySelector('.group-header').textContent.replace(/\s+/g, ' ').trim();
      const sc = ss.querySelector('.group-body.collapsed') ? ' [closed]' : '';
      return `      ${sh}${sc}: ${[...ss.querySelectorAll('.task-title-btn')].map(x => x.textContent).join(', ')}`;
    });
    return `   ${h}${closed}\n${subs.join('\n')}`;
  }).join('\n'));
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  console.log('Timeline:\n' + await tree());
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/tl-time.png') + '' });
  // + on Today › 30m pre-fills both
  await p.tap('.group-section .group-section .group-head-row:has-text("Up to 30m") .group-add-btn >> nth=1'); await p.waitForTimeout(200);
  console.log('+ on a date › time group:', await p.$$eval('#sheet-chips .prop-chip', c => c.map(x => x.textContent.replace(/\s+/g, ' ').trim()).filter(t => /Due|30m/.test(t)).join(' | ')));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  await p.tap('#btn-toggle-drawer'); console.log('Filters show: Group By =', await p.$eval('#group-by-primary', e => e.selectedOptions[0].textContent), '| Then By =', await p.$eval('#group-by-secondary', e => e.selectedOptions[0].textContent)); await p.tap('#btn-close-drawer');
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
