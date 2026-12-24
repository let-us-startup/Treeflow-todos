// One search for the suggestions and the location box: the feature is typed first, so the start of the text decides.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await c.route('http://localhost:9/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: path.resolve(__dirname, '../public/index.html'), contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:9/?demo=1');
  await p.evaluate(() => {
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }, x);
    s.tasks = [T('a', 'App dev planning'), T('r', 'Random', { parentId: 'a' }), T('s', 'Shorebird upgrade on every old Android phone', { parentId: 'r' }), T('l', 'Login page', { updatedAt: 9 }),
      T('v', 'Vipul challenge'), T('v2', 'Vipul meditation challenge', { parentId: 'v', updatedAt: 9 }), T('m', 'Marketing ideas'), T('m2', 'Marketing budget'),
      T('c', 'Chat feature'), T('cp', 'Chat page', { parentId: 'c' }), T('cb', 'Chat page send button stuck', { parentId: 'cp', updatedAt: 9 }), T('cg', 'Group chat', { parentId: 'c' }), T('cd', 'DM chat', { parentId: 'c' }), T('cn', 'Notification on chat', { parentId: 'c' }), T('sn', 'Send notification'), T('sx', 'Email', { parentId: 'sn' }), T('tp', 'Tasks page', { parentId: 'r' }), T('tq', 'The Recent view should include the task')];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  const best = async (t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(230); return (await p.isVisible('#loc-best')) ? '→' + (await p.textContent('#loc-best .loc-best-name')).trim() : '-'; };
  const SB = '→Shorebird upgrade on every old Android phone';
  for (const [t, want, why] of [
    ['Shorebird', SB, 'one word finds a nested task with a long name'],
    ['Shorebird login', SB, 'first word nested beats second word at the top level'],
    ['Shorebird login page', SB, 'more words on the other task don\'t change it'],
    ['Login shorebird', '→Login page', 'the other way round'],
    ['Log in shorebird', '→Login page', '"log in" counts as the first word'],
    ['Fix the shorebird login', SB, 'common words are skipped'],
    ['Dentist login shorebird', '→Login page', 'first word matches nothing: the next one decides'],
    ['Vipul reel', '→Vipul challenge', 'same word in both: the parent'],
    ['Vipul meditation challenge', '→Vipul meditation challenge', 'its whole name typed'],
    ['Marketing budget', '→Marketing budget', 'same word, same level: the closest'],
    ['Chat', '→Chat feature', 'the feature'],
    ['Chat page send button not visible', '→Chat page', 'the feature stays ahead of a small task with more of the words'],
    ['chat pages: header', '→Chat page', 'capitals and plurals don\'t matter'],
    ['Fix chat page header', '→Chat page', 'common words at the start are skipped'],
    ['Chat notification sound', '→Notification on chat', 'any order in the name'],
    ['Group chat mute button', '→Group chat', 'two words'],
    ['DM bug', '→DM chat', 'short names'],
    ['Notification not coming in group chat', '→Notification on chat', 'the first word decides; starts with it, though nested'],
    ['Task page scroll', '→Tasks page', 'one letter off in the plural'],
  ]) { const g = await best(t); ok(g === want, `"${t}" ${g} (${why})`); }
  // "Local" is a word of its own: not the start of "Localisation"
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); const T = (id, title, parentId) => ({ id, title, parentId, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 });
    s.tasks.push(T('lo', 'Localisation', null), T('lo1', 'Hindi texts', 'lo'), T('nf', 'Notifications', 'r'), T('ln', 'Local notification', 'nf')); });
  for (const [t, want] of [['Local', 'Local notification'], ['Local n', 'Local notification'], ['Local notification', 'Local notification'], ['Local notification sound', 'Local notification'], ['Local cache', 'Local notification'],
    ['Loca', 'Localisation'], ['Locali', 'Localisation'], ['Localisation', 'Localisation'], ['Localisation of notification', 'Localisation']]) { const g = await best(t); ok(g === '→' + want, `"${t}" ${g}`); }
  const listed = async (n) => { await best(n); if (!(await p.isVisible('#loc-more'))) return 'only →' + await p.textContent('#loc-best .loc-best-name'); await p.tap('#loc-more'); await p.waitForTimeout(150); const r = await p.$$eval('#loc-dd-list .loc-opt:has(mark) .loc-opt-name', e => e.map(x => x.textContent).join()); await p.keyboard.press('Escape'); return r; };
  let l = await listed('Local'); ok(l === 'Local notification,Localisation', 'both are listed while "Local" may still grow: ' + l);
  l = await listed('Tasks page scroll'); ok(l === 'only →Tasks page', 'not everything with "task" in it: ' + l);
  l = await listed('Chat page send button not visible'); ok(l === 'Chat page,Chat page send button stuck', 'the similar task is listed under its feature: ' + l);
  // Where it lives: a small breadcrumb above the name
  const path_ = async (n) => { await best(n); return (await p.$('#loc-best .loc-best-path')) ? await p.textContent('#loc-best .loc-best-path') : ''; };
  ok(await path_('Tasks page scroll') === 'App dev planning›Random', 'nested: shows its path: ' + await path_('Tasks page scroll'));
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-best-path.png') });
  ok(await path_('Login') === '' && (await (await p.$('#loc-best')).boundingBox()).height === 30, 'top level: just the name');
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); let up = 'tp'; ['A fairly long name for a level <i>here</i>', 'Another really long level name to squeeze', 'Third long level name in the middle', 'Fourth long level name near the end'].forEach((t, i) => { s.tasks.push({ id: 'z' + i, title: t, parentId: up, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }); up = 'z' + i; }); s.tasks.push({ id: 'zz', title: 'Zebra with a name that is much too long to fit on one line of the phone', parentId: up, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }); });
  ok(await path_('Zebra crash') === '…›Third long level name in the middle›Fourth long level name near the end', 'deep: the nearest two: ' + await path_('Zebra crash'));
  ok(await p.evaluate(() => { const r = document.getElementById('loc-suggest').getBoundingClientRect(), b = document.getElementById('loc-best').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && b.right <= innerWidth - 10 && r.left >= 0; }), 'fits the phone');
  ok(await p.$eval('#loc-best .row-path-btn:last-child', e => e.offsetWidth) > await p.$eval('#loc-best .row-path-btn', e => e.offsetWidth), 'the closest parent gets the most room');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/loc-best-deep.png') });
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
