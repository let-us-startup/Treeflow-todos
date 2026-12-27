// One Tags chip in the sheet: pick several tags from any group, search, and create new tags (in a group, or a new group).
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  const groups = await p.evaluate(() => window.TreeFlowApp.getState().tagGroups.map(g => g.name + ':' + g.tags.length));
  console.log('groups:', groups.join(', '));
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  await p.fill('#task-title-input', 'Tag me');
  const chips = await p.$$eval('#sheet-chips .prop-chip', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(chips.filter(c => /Tags/.test(c)).length === 1 && !chips.some(c => /Context/.test(c)), 'one Tags chip, no per-group chips: ' + chips.join(' | '));
  await p.tap('#sheet-tags-chip'); await p.waitForTimeout(150);
  const secs = await p.$$eval('#group-options .tag-sec-name', e => e.map(x => x.textContent));
  ok(secs.length === groups.filter(g => !g.endsWith(':0')).length, 'every group listed: ' + secs.join(', '));
  const pills = p.locator('#group-options .tag-pill');
  await pills.nth(0).tap(); await p.waitForTimeout(100);
  await pills.nth(1).tap(); await p.waitForTimeout(100);
  ok(await p.isVisible('#group-options .tag-panel'), 'panel stays open while picking');
  ok(await p.locator('#group-options .tag-pill.selected').count() === 2, 'two picked, with ✓');
  await p.fill('#group-options .tag-search', 'xyzzy design');
  ok(await p.isVisible('#group-options .tag-create-btn'), 'unknown name offers Create');
  ok((await p.textContent('#group-options .tag-empty')).includes('No tag called'), 'and says none match');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/tags-create.png') });
  await p.tap('#group-options .tag-create-btn'); await p.waitForTimeout(150);
  let st = await p.evaluate(() => window.TreeFlowApp.getState());
  const made = st.tagGroups.flatMap(g => g.tags.map(t => ({ ...t, g: g.name }))).find(t => t.name === 'xyzzy design');
  ok(made, 'tag created in ' + (made && made.g));
  // New group
  await p.fill('#group-options .tag-search', 'Client A');
  await p.selectOption('#group-options .tag-group-select', '__new');
  await p.fill('#group-options .tag-new-group', 'Clients');
  await p.tap('#group-options .tag-create-btn'); await p.waitForTimeout(150);
  st = await p.evaluate(() => window.TreeFlowApp.getState());
  ok(st.tagGroups.some(g => g.name === 'Clients' && g.tags.some(t => t.name === 'Client A')), 'new group Clients with Client A');
  // Search filters
  await p.fill('#group-options .tag-search', 'client');
  ok(await p.locator('#group-options .tag-pill').count() === 1, 'search narrows the list');
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/tags-panel.png') });
  await p.tap('#group-options .tag-done'); await p.waitForTimeout(100);
  ok((await p.textContent('#sheet-tags-picked')).includes('+2'), 'chip shows two tags +2: ' + (await p.textContent('#sheet-tags-picked')).trim());
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  st = await p.evaluate(() => window.TreeFlowApp.getState());
  ok(st.tasks.find(t => t.title === 'Tag me').tagIds.length === 4, 'task saved with 4 tags');
  ok(!errs.length, 'no errors ' + errs.join(';'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
