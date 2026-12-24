// Suggested places: the earliest typed word decides, even for a nested task; same word → parent first, then the closest.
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
      T('v', 'Vipul challenge'), T('v2', 'Vipul meditation challenge', { parentId: 'v', updatedAt: 9 }), T('m', 'Marketing ideas'), T('m2', 'Marketing budget')];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  const best = async (t) => { await p.fill('#task-title-input', t); await p.waitForTimeout(230); return (await p.isVisible('#loc-best')) ? (await p.textContent('#loc-best')).trim() : '-'; };
  const SB = '→Shorebird upgrade on every old Android phone';
  for (const [t, want, why] of [
    ['Shorebird', SB, 'one word finds a nested task with a long name'],
    ['Shorebird login', SB, 'first word nested beats second word at the top level'],
    ['Shorebird login page', SB, 'more words on the other task don\'t change it'],
    ['Login shorebird', '→Login page', 'the other way round'],
    ['Log in shorebird', '→Login page', '"log in" counts as the first word'],
    ['Fix the shorebird login', SB, 'common words are skipped'],
    ['Dentist login shorebird', '→Login page', 'first word matches nothing: the next one decides'],
    ['Vipul meditation challenge', '→Vipul challenge', 'same word in both: the parent'],
    ['Marketing budget', '→Marketing budget', 'same word, same level: the closest'],
  ]) { const g = await best(t); ok(g === want, `"${t}" ${g} (${why})`); }
  await best('Shorebird login');
  ok((await p.textContent('#loc-more')).trim() === '+1 more', 'the other match is one tap away');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
