const { chromium, devices } = require('./with-priority');
// The checkbox opens the status sheet: pick Closed to tick, Open to untick.
const pickToggle = async (pg) => { await pg.waitForTimeout(150); if (!(await pg.isVisible('#pick-backdrop.open'))) return; if (!/^Status/.test(await pg.textContent('#pick-backdrop .modal-title'))) return; const sel = await pg.$('#pick-backdrop .pick-item.sel .pick-name'); const cur = sel ? (await sel.textContent()).trim() : ''; await pg.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${cur === 'Closed' ? 'Open' : 'Closed'}"))`); await pg.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const lane = () => p.$$eval('#prio-lane .task-row', r => r.map(x => x.querySelector('.task-title-btn').textContent.slice(0,22) + '[' + x.querySelector('.prio-badge').textContent.replace('★ ','') + ']').join(' / '));
  const more = async () => (await p.$('#prio-lane .prio-more')) ? await p.textContent('#prio-lane .prio-more') : '-';
  console.log('views:', await p.$$eval('#views-bar .view-chip', c => c.map(x => x.textContent).join(' | ')));
  await p.click('#mode-execute').then(() => p.click('#views-bar >> text=By Time')); await p.waitForTimeout(150);
  console.log('1 fresh Focus:', await lane(), '| more:', await more());
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/focus-1.png') + '' });
  // add a normal priority task (goes to bottom)
  await p.click('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Book dentist'); await p.click('#sheet-chips >> text=Priority');
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/focus-sheet.png') + '' });
  await p.click('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  await p.click('#ts-dismiss').catch(()=>{});
  console.log('2 add priority:', await lane(), '| more:', await more());
  // add an urgent task with Do it now
  await p.click('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Fix login bug'); await p.click('#sheet-chips >> text=Priority'); await p.click('#sheet-chips >> text=Do it now');
  await p.click('#sheet-chips >> text=Estimate'); await p.click('#group-options .tag-pill >> text=30m');
  await p.click('#btn-save-task'); await p.waitForTimeout(300); if (await p.isVisible('.tbx-close')) { await p.tap('.tbx-close'); await p.waitForTimeout(150); }
  console.log('3 do it now:', await lane(), '| more:', await more(), '| toast:', await p.textContent('#toast'));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/focus-2.png') + '' });
  // show more
  await p.click('#prio-lane .prio-more'); console.log('4 show more:', await lane());
  // star menu: move "Pick up firm tofu" (#3) up
  await p.click('#prio-lane .task-row:has-text("Pick up") .prio-action');
  console.log('5 menu:', await p.$$eval('.prio-menu > *', x => x.map(e => e.textContent).join(' | ')));
  await p.screenshot({ path: '' + require('path').resolve(__dirname, '../screenshots/focus-menu.png') + '' });
  await p.click('.prio-menu >> text=Move up'); await p.waitForTimeout(100);
  console.log('6 moved up:', await lane());
  // star on a non-priority task in time group: Do it now
  await p.click('.group-section .task-row:has-text("Verify backup") .prio-action').catch(async()=>{ await p.click('.group-header >> text=5m'); await p.click('.group-section .task-row:has-text("Verify backup") .prio-action'); });
  await p.click('.prio-menu >> text=Do it now'); await p.waitForTimeout(100);
  console.log('7 do it now from ★:', await lane());
  // remove + undo
  await p.click('#prio-lane .task-row:has-text("Verify backup") .prio-action'); await p.click('.prio-menu >> text=Remove from Priority');
  console.log('8 removed:', await lane()); await p.click('.toast-undo'); console.log('  undo:', await lane());
  // complete #1 -> next becomes Do now
  await p.click('#prio-lane .task-row >> nth=0 >> .task-checkbox'); await p.waitForTimeout(200);
  await pickToggle(p);
  console.log('9 after finishing #1:', await lane());
  // badge jump from a time group (expand 2h+ group)
  const gid = await p.evaluate(() => { const secs=[...document.querySelectorAll('#task-output > .group-section')]; return secs.findIndex(sec => sec.querySelector('.prio-badge.mini-badge-link')); });
  const sec = p.locator('#task-output > .group-section').nth(gid);
  if (await sec.locator('.group-body.collapsed').count()) await sec.locator('.group-header').click();
  await p.waitForTimeout(100);
  const badge = p.locator('#task-output > .group-section').nth(gid).locator('.prio-badge.mini-badge-link').first();
  const bt = await badge.textContent(); await badge.click(); await p.waitForTimeout(500);
  console.log('10 badge', bt, 'flashed row:', await p.$eval('#prio-lane .reveal-flash .task-title-btn', e => e.textContent).catch(()=> 'none'));
  // All Tasks view shows badge, and clicking it switches to Focus
  await p.click('#mode-plan'); await p.waitForTimeout(100);
  console.log('11 lane in All Tasks?', !!(await p.$('#prio-lane')), '| badges:', await p.$$eval('.prio-badge', b => b.map(x => x.textContent).join(', ')));
  await p.locator('.prio-badge').first().click(); await p.waitForTimeout(300);
  console.log('   after badge click:', await p.textContent('#active-view-heading'));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
