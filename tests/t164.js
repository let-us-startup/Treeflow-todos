// Two best matches: the same feature can be in two places. The second is folded to its path and name.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const start = async (opts) => { const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark', ...opts })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n });
      s.tasks = [T('app', 'App dev planning', null), T('fin', 'Finalize texts inside app', 'app'), T('men', 'Mentor support feature', 'fin'), T('mk', 'Marketing', null), T('web', 'Website', 'mk'), T('men2', 'Mentor support page', 'web'),
        T('pa', 'Payment one', 'app'), T('pb', 'Payment two', 'app'), T('ga', 'Garden', null), T('gb', 'Garden tools', null), T('chat', 'Chat page', 'app'), T('ch1', 'Chat page send button', 'chat'),
        T('no1', 'Notebook red', 'app'), T('no2', 'Notebook blue', 'mk'), T('no3', 'Notebook green', 'web'), T('no4', 'Notebook gray', 'fin'), T('solo', 'Zebra', 'web')]; localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForTimeout(300); await p.click('#fab-add-task'); await p.waitForTimeout(300); return p; };
  const type = async (p, t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(260); }, loc = (p) => p.textContent('#loc-trigger-text').then(t => t.replace(/^.*›/, '').trim()), shot = (p, n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/' + n + '.png') });
  // Each card: its lines, > per level; folded ones in brackets with their path
  const cards = (p) => p.$$eval('#loc-tree .loc-card', c => c.map(x => x.querySelector('.loc-fold') ? '[' + x.querySelector('.loc-fold-path').textContent + ' ' + x.querySelector('.loc-best-name').textContent + ']' : [...x.children].map(r => '>'.repeat(+r.style.getPropertyValue('--lv')) + r.querySelector('.loc-up-name, .loc-best-name').textContent).join(',')).join(' | '));
  const again = async (p) => { await p.evaluate(() => { document.getElementById('task-title-input').value = ''; }); await p.keyboard.press('Escape'); await p.waitForTimeout(250); await p.click('#fab-add-task'); await p.waitForTimeout(300); };
  let p = await start(); await type(p, 'Mentor support bug');
  ok(await cards(p) === 'App dev planning,>Finalize texts inside app,>>Mentor support feature | [Marketing › Website → Mentor support page]', 'two places: ' + await cards(p)); ok(!(await p.isVisible('#loc-more')), 'nothing more to show'); await shot(p, 't164-two');
  await p.tap('.loc-unfold'); await p.waitForTimeout(250); ok(await cards(p) === '[App dev planning › Finalize texts inside app → Mentor support feature] | Marketing,>Website,>>Mentor support page', '▸ opens the second and folds the first: ' + await cards(p)); await shot(p, 't164-second-open');
  await p.tap('.loc-unfold'); await p.waitForTimeout(250); ok(/^App dev planning,.*\| \[Marketing/.test(await cards(p)), 'and back');
  await p.tap('#loc-second'); await p.waitForTimeout(200); ok(await loc(p) === 'Mentor support page' && await p.inputValue('#task-title-input') === 'Bug', 'the second: goes there, its words leave the name: ' + await p.inputValue('#task-title-input')); await again(p);
  await type(p, 'Mentor support bug'); await p.tap('.loc-unfold'); await p.waitForTimeout(250); await p.tap('#loc-tree .loc-up-name[data-id="web"]'); await p.waitForTimeout(200); ok(await loc(p) === 'Website' && await p.inputValue('#task-title-input') === 'Mentor support bug', 'a parent of the second: the name stays'); await again(p);
  await type(p, 'Mentor support bug'); await p.tap('.loc-fold .loc-look'); await p.waitForTimeout(250); ok(/Marketing/.test(await p.innerText('.look-path')) && await p.isVisible('.look-put[data-id="men2"]'), 'look inside the second'); await p.tap('.look-put[data-id="men2"]'); await p.waitForTimeout(200); ok(await loc(p) === 'Mentor support page', 'and pick it there'); await again(p);
  await type(p, 'Payment fails'); ok(await cards(p) === 'App dev planning,>Payment one,>Payment two', 'same parent: one more line: ' + await cards(p)); await shot(p, 't164-same');
  await type(p, 'Chat page crash'); ok(await cards(p) === 'App dev planning,>Chat page,>>Chat page send button', 'the second is inside the first: ' + await cards(p));
  await type(p, 'Garden hose'); ok(await cards(p) === 'Garden,Garden tools', 'both at the top level: ' + await cards(p));
  await type(p, 'Zebra crash'); ok(await cards(p) === 'Marketing,>Website,>>Zebra', 'only one match: as before');
  await type(p, 'Notebook page'); ok((await p.locator('#loc-tree .loc-best').count()) === 2 && await p.innerText('#loc-more') === '+2 more', 'four matches: two shown, ' + await p.innerText('#loc-more')); await shot(p, 't164-more');
  await p.tap('#loc-more'); await p.waitForTimeout(200); await p.tap('#loc-dd-list .loc-opt:has(mark):has-text("gray") .loc-opt-name'); await p.waitForTimeout(200); ok(await loc(p) === 'Notebook gray' && await p.inputValue('#task-title-input') === 'Page', 'from the rest: also takes its word out'); await again(p);
  await type(p, 'Mentor support bug'); await p.tap('#loc-no'); await p.waitForTimeout(250); ok(!(await p.isVisible('#loc-suggest')), '✕ hides both');
  for (const [n, o] of [['320', { viewport: { width: 320, height: 568 } }], ['desk', { viewport: { width: 1440, height: 900 }, isMobile: false }]]) {
    p = await start(o); await type(p, 'Mentor support bug'); await shot(p, 't164-' + n);
    ok(await p.evaluate(() => { const f = document.getElementById('task-form'); return f.scrollWidth <= f.clientWidth && [...document.querySelectorAll('#loc-tree button')].every(x => { const r = x.getBoundingClientRect(); return r.height >= 34 && r.width >= 35 && r.right <= innerWidth - 12; }); }), n + ': fits, big enough to tap');
  }
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
