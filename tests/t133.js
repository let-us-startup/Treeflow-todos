// A tag group called "Status" next to the real Status: Group By tells them apart, and the real one groups Todo etc.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; };
  // http, because Chromium can drop file:// localStorage on a reload
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: require('path').resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState(), n = Date.now();
    s.tagGroups.push({ id: 'g-st', name: 'Status', mandatory: false, tags: [{ id: 't-doing', name: 'Doing', color: '#8b5cf6' }] });
    s.statusList = [{ id: 'todo', name: 'Todo', color: '#14b8a6', done: false }, { id: 'planning', name: 'Planning', color: '#f59e0b', done: false }];
    const t = (id, x) => ({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '', ...x });
    s.tasks = [t('A', { tagIds: ['t-doing'] }), t('B', { status: 'todo' }), t('C', { status: 'planning' }), t('D', {})];
    s.views.push({ ...s.views.find(v => v.id === 'view-timeline'), id: 'v1', name: 'Status', builtin: false, dueFilter: [], groupByPrimary: 'tagGroup:g-st', groupBySecondary: 'none' });
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForSelector('#mode-execute');
  await p.tap('#mode-execute'); await p.waitForTimeout(200);
  await p.tap('#views-bar .view-chip[data-view-id="v1"]'); await p.waitForTimeout(200);
  const heads = () => p.$$eval('.group-head-row', e => e.map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | '));
  let h = await heads();
  ok(/Doing/.test(h) && /No Status tag/.test(h) && !/Todo/.test(h), 'grouped by the tag group: ' + h);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  const opts = await p.$$eval('#group-by-primary option', e => e.map(x => x.textContent));
  ok(opts.includes('Status (tags)') && opts.filter(x => x === 'Status').length === 1, 'options differ: ' + opts.join(', '));
  await p.selectOption('#group-by-primary', { label: 'Status' }); await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(150);
  if (await p.isVisible('#btn-x-drawer')) await p.tap('#btn-x-drawer');
  await p.waitForTimeout(200); h = await heads();
  ok(/Open/.test(h) && /Todo/.test(h) && /Planning/.test(h) && !/No Status/.test(h), 'real Status: each has its group: ' + h);
  await p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/status-groups.png') });
  await p.reload(); await p.waitForTimeout(300);
  ok(/Todo/.test(await heads()), 'saved in the view');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
