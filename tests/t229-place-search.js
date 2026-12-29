// The search from the place button shows the same cards as the suggestions under In.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let fails = 0; const errs = [], ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const LIST = '#loc-dd-list', rowOf = (t) => `${LIST} .loc-card .loc-opt:has-text("${t}")`;
  for (const [size, opt] of [['phone', { ...devices['iPhone 13'], colorScheme: 'dark' }], ['computer', { viewport: { width: 1280, height: 800 } }]]) {
    const p = await (await b.newContext(opt)).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); const wait = (n) => p.waitForTimeout(n);
    await p.goto('file://' + path.resolve(__dirname, '../public/index.html') + '?demo=1');
    await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const T = (id, title, parentId) => ({ id, title, parentId: parentId || null, completed: false, tagIds: [], createdAt: ++n, updatedAt: n });
      s.tasks = [T('w', 'Website'), T('wm', 'Fix mentor <b>page</b>', 'w'), T('app', 'App dev'), T('fin', 'Finalize texts', 'app'), T('m', 'Mentor support', 'fin'), T('chat', 'Chat with it', 'm'),
        T('d1', 'One', 'app'), T('d2', 'Two', 'd1'), T('d3', 'Three', 'd2'), T('d4', 'Four', 'd3'), T('d5', 'Invoice sheet', 'd4')]; window.TreeFlowApp.render(); });
    const open = async (q) => { if (!(await p.isVisible('#loc-dropdown'))) await p.click('#loc-trigger'); await wait(60); await p.fill('#loc-dd-search', q); await wait(120); };
    const rows = () => p.$$eval(`${LIST} .loc-card`, c => c.map(x => [...x.querySelectorAll('.loc-opt')].map(e => e.style.getPropertyValue('--lv') + e.querySelector('.loc-opt-name').textContent).join(' > ')).join(' | '));
    const place = () => p.textContent('#loc-trigger-text'), pic = (n) => p.screenshot({ path: path.resolve(__dirname, `../screenshots/t229-${size}-${n}.png`) });
    const look = (sel) => p.$eval(sel, e => { const c = getComputedStyle(e), n = getComputedStyle(e.querySelector('.loc-best, .loc-up-name')), k = getComputedStyle(e.closest('.loc-card')); return [n.fontSize, n.fontWeight, n.color, c.backgroundColor, Math.round(e.getBoundingClientRect().height), k.borderRadius, k.backgroundColor, k.borderColor, getComputedStyle(e.querySelector('.loc-best, .loc-up-name'), '::before').content, Math.round(e.querySelector('.loc-look').getBoundingClientRect().height)].join(); });
    await p.click('#fab-add-task'); await wait(350); await p.fill('#task-title-input', 'Mentor support'); await wait(300);
    const best = await look('#loc-tree .loc-best-row:has(#loc-best)'), up = await look('#loc-tree .loc-up:not(.loc-up-more)'); await pic('suggest');
    await p.click('#loc-trigger'); await wait(100); ok(!(await p.$(`${LIST} .loc-card`)) && await p.$(`${LIST} .loc-twisty`), size + ': nothing typed: the list to browse, as before'); await pic('browse');
    await open('mentor'); ok(await rows() === '0App dev > 1Finalize texts > 2Mentor support | 0Website > 1Fix mentor <b>page</b>', 'a card for each, the best first: ' + await rows()); await pic('search');
    const best2 = await look(`${LIST} .loc-opt.kb`), up2 = await look(`${LIST} .loc-up`);
    ok(best2 === best, `the match looks the same\n  ${best}\n  ${best2}`); ok(up2 === up, `the task above it too\n  ${up}\n  ${up2}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
    await p.click(rowOf('Mentor support') + ' .loc-look'); await wait(150); ok(await p.isVisible('#look-backdrop.open') && /Chat with it/.test(await p.innerText('.look-list')), '› looks inside'); await pic('look');
    await p.click('.look-name[data-id="chat"]'); await p.click('.look-name[data-id="m"]'); await wait(80); await p.click('#look-backdrop .tbx-close'); await wait(100);
    ok(await p.isVisible('#loc-dropdown') && await p.inputValue('#loc-dd-search') === 'mentor' && await p.evaluate(() => document.activeElement.id) === 'loc-dd-search', 'closed: back in the same search');
    await p.click(rowOf('Mentor support') + ' .loc-look'); await wait(100); await p.click('.look-put[data-id="chat"]'); await wait(150);
    ok(await place() === 'Mentor support›Chat with it' && !(await p.isVisible('#loc-dropdown')) && await p.inputValue('#task-title-input') === 'Mentor support', 'Put here picks it, the name stays: ' + await place());
    await open('mentor'); await p.click(rowOf('Finalize texts') + ' .loc-opt-name'); await wait(150); ok(await place() === 'App dev›Finalize texts', 'a task above the match can be picked');
    await open('invoice'); ok(await rows() === '0… 3 more above > 1Three > 2Four > 3Invoice sheet', 'long path: the nearest two ' + await rows());
    await p.click(rowOf('… 3 more above') + ' .loc-opt-name'); await wait(80); ok(await rows() === '0App dev > 1One > 2Two > 3Three > 4Four > 5Invoice sheet', 'tap: the whole path, still open ' + await rows()); await pic('long');
    await p.press('#loc-dd-search', 'Enter'); await wait(150); ok(await place() === 'Four›Invoice sheet', 'Enter still picks the match: ' + await place());
    await open('mentor'); await p.press('#loc-dd-search', 'Enter'); await wait(150); ok(await place() === 'Finalize texts›Mentor support', 'Enter picks the best');
    await open('mentor'); ok(await p.$$eval(`${LIST} .loc-opt.current .loc-check`, e => e.length) === 1, 'the place now has a ✓'); await p.close();
  }
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs)); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
