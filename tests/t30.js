const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const p = await ctx.newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const clip = () => p.evaluate(() => navigator.clipboard.readText());
  const n = () => p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tasks.length);
  async function swipe(title, dx, hold = false) {
    return p.evaluate(async ({ title, dx, hold }) => {
      const row = [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent.startsWith(title) && r.offsetParent);
      const r = row.getBoundingClientRect(); const x0 = r.left + r.width * 0.5, y0 = r.top + r.height / 2;
      const ev = (t, x) => row.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y0 }));
      ev('pointerdown', x0); for (let i = 1; i <= 10; i++) { ev('pointermove', x0 + dx * i / 10); await new Promise(r => setTimeout(r, 16)); }
      const info = { label: row.parentElement.querySelector(dx > 0 ? '.swipe-bg-copy .swipe-bg-label' : '.swipe-bg:not(.swipe-bg-copy) .swipe-bg-label').textContent, ready: row.parentElement.classList.contains('swipe-ready') };
      if (!hold) ev('pointerup', x0 + dx);
      return info;
    }, { title, dx, hold });
  }
  await p.evaluate(() => navigator.clipboard.writeText('(empty)'));
  // copy: short right swipe does nothing
  let r = await swipe('Weekly Training', 50); await p.waitForTimeout(300);
  console.log('1 short right swipe:', JSON.stringify(r), '| clipboard:', await clip(), '| tasks', await n());
  r = await swipe('Weekly Training', 140, true); await p.waitForTimeout(100);
  const box = await p.locator('.swipe-wrap.swiping').boundingBox();
  await p.evaluate(() => { const row = document.querySelector('.swipe-wrap.swiping > .task-row'); const r = row.getBoundingClientRect(); row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: r.left + 200, clientY: r.top + 10 })); });
  await p.waitForTimeout(300);
  console.log('2 right swipe:', JSON.stringify(r), '| clipboard:', JSON.stringify(await clip()), '| toast:', await p.textContent('#toast'), '| tasks', await n(), '| row back:', await p.$eval('.task-row', e => e.style.transform === ''));
  // left swipe still deletes
  r = await swipe('Creator & Team', -260); await p.waitForTimeout(300); await p.tap('#delete-task-backdrop .del-yes'); await p.waitForTimeout(600); console.log('3 left swipe still deletes -> tasks', await n()); await p.tap('.toast-undo'); await p.waitForTimeout(200);
  // sheet copy button
  await p.tap('.task-row:has-text("Creator & Team") .row-edit-action'); await p.waitForTimeout(250);
  await p.tap('#btn-copy-title'); await p.waitForTimeout(150);
  console.log('4 sheet copy button:', JSON.stringify(await clip()), '| toast:', await p.textContent('#toast'));
  await p.locator('#task-sheet').screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/c-2.png') + '' });
  await p.fill('#task-title-input', ''); console.log('  hidden when title empty:', await p.$eval('#btn-copy-title', e => e.hidden));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // delete all
  await p.tap('#btn-more'); console.log('5 menu:', await p.$$eval('#more-menu .more-item', e => e.map(x => x.textContent).join(' | ')));
  await p.tap('#btn-open-delete-all'); await p.waitForTimeout(150);
  console.log('  summary:', await p.textContent('#delete-all-summary'), '| confirm:', await p.textContent('#btn-delete-all-confirm'));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/c-3.png') + '' });
  await p.tap('#btn-delete-all-cancel'); console.log('  cancel -> tasks', await n());
  await p.tap('#btn-more'); await p.tap('#btn-open-delete-all'); await p.waitForTimeout(100);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#btn-delete-all-backup')]);
  console.log('  backup first:', dl.suggestedFilename(), '| window still open:', await p.$eval('#delete-all-backdrop', e => e.classList.contains('open')));
  await p.tap('#btn-delete-all-confirm'); await p.waitForTimeout(250);
  console.log('6 deleted -> tasks', await n(), '| toast:', await p.textContent('#toast'), '| empty state:', await p.textContent('.empty-state h3'));
  const tags = await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')).tagGroups.length);
  console.log('  tag groups kept:', tags);
  await p.tap('.toast-undo'); await p.waitForTimeout(200); console.log('  undo -> tasks', await n());
  // nothing to delete
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks = []; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }); await p.reload(); await p.waitForTimeout(150);
  await p.tap('#btn-more'); await p.tap('#btn-open-delete-all'); await p.waitForTimeout(100);
  console.log('7 when empty:', await p.textContent('#delete-all-summary'), '| confirm disabled:', await p.$eval('#btn-delete-all-confirm', e => e.disabled));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
