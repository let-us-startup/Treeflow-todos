// The owner sets where everyone starts: sub view, Priority filter and sort. Used on a refresh by hand, when the page
// comes back by itself after 30 minutes, and after 4 hours away.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const add = (p, v) => local(p, `st.views.push({ ...st.views.find(v => v.id === 'view-timeline'), builtin: false, groupByPrimary: 'none', groupBySecondary: 'none', dueFilter: [], showPriority: true, ...a });`, v);
  await add(A, { id: 'today', name: 'Today', scope: 'team', dueFilter: ['today'] });
  await add(A, { id: 'mine', name: 'Mine', scope: 'personal', dueFilter: ['week'] });
  await local(A, `const n = Date.now(); ['One','Two'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: i ? '' : a, prioRank: i + 1 }));`, new Date().toLocaleDateString('en-CA'));
  ok(await until(() => B.evaluate(() => { const s = window.TreeFlowApp.getState(); return s.views.some(v => v.id === 'today') && s.tasks.length === 2; })), 'view and tasks reach the member');
  // owner sets it
  await A.tap('#btn-more'); await wait(150); await A.tap('#team-menu-items [data-team="settings"]'); await wait(300);
  const opts = await A.$$eval('[data-start="view"] option', e => e.map(x => x.textContent));
  ok(opts.includes('Today') && opts.includes('Timeline') && !opts.includes('Mine') && !opts.includes('Plan'), 'only team sub views to pick from: ' + opts.join());
  ok(await A.inputValue('[data-start="view"]') === 'view-timeline', 'Timeline until changed');
  await shot(A, 'team-start');
  await A.selectOption('[data-start="view"]', 'today'); await A.selectOption('[data-start="prioFilter"]', 'today'); await A.selectOption('[data-start="prioSort"]', 'due');
  ok(await until(() => B.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_team_start') || '{}'); return s.view === 'today' && s.prioFilter === 'today' && s.prioSort === 'due'; })), 'the choice reaches the member');
  const where = (p) => p.evaluate(() => { const s = window.TreeFlowApp.getState(); return { view: s.activeViewId, task: s.focusedTaskId || null, q: s.searchQuery, person: s.personFilter || null, chip: document.getElementById('person-filter-chip').innerText.replace(/\s+/g, ' ').trim(), filter: localStorage.getItem('treeflow_prio_filter'), sort: localStorage.getItem('treeflow_prio_sort'), lane: (document.querySelector('#prio-filter-btn') || {}).innerText }; });
  const is = async (p, view) => { try { const w = await where(p); return w.view === view && w; } catch (_) { return false; } };
  const wander = (p) => p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.activeViewId = 'view-all'; s.focusedTaskId = 'One'; s.searchQuery = ''; s.personFilter = null; localStorage.removeItem('treeflow_prio_filter'); localStorage.setItem('treeflow_prio_sort', 'manual'); window.TreeFlowApp.render(); window.TreeFlowApp.applyRemote(() => {}); });
  // Reload as if the app was last on screen this long ago (written after the page's own "seen" on its way out)
  const reload = async (p, minutesAgo) => {
    await p.evaluate((m) => window.addEventListener('pagehide', () => localStorage.setItem('treeflow_team_seen', String(Date.now() - m * 60000))), minutesAgo);
    await p.reload(); await until(() => p.evaluate(() => !!(window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.viewsLoaded.team)).catch(() => false)); await wait(400);
  };
  ok((await where(B)).view !== 'today', 'nothing moves under someone who is using the app');
  await wander(B); await reload(B, 20);
  let w = await where(B);
  ok(w.view === 'view-all' && w.task === 'One' && !w.filter, 'reloaded by the phone within 30 minutes: keeps the place ' + JSON.stringify(w));
  await reload(B, 31);
  w = await until(() => is(B, 'today'));
  ok(w && !w.task && w.filter === 'today' && w.sort === 'due' && /Today/.test(w.lane), 'after 30 minutes: the team start ' + JSON.stringify(w));
  const ub = await uidOf(B), ua = await uidOf(A);
  ok(w.person === ub && /Mine/.test(w.chip), 'and on their own tasks: ' + w.chip);
  // by hand: always, even a moment later; not when the phone had closed the page, nor for the update button
  await wander(B); await B.evaluate(() => localStorage.setItem('test_by_hand', '1')); await reload(B, 0);
  w = await until(() => is(B, 'today'));
  ok(w && !w.task && w.person === ub && w.filter === 'today', 'refreshed by hand right away: the team start ' + JSON.stringify(w));
  await B.context().addInitScript(() => { if (localStorage.getItem('test_discarded')) Object.defineProperty(document, 'wasDiscarded', { get: () => true }); });
  await wander(B); await B.evaluate(() => localStorage.setItem('test_discarded', '1')); await reload(B, 5);
  ok((await where(B)).task === 'One', 'a page the phone had closed keeps the place');
  await B.evaluate(() => { localStorage.removeItem('test_discarded'); sessionStorage.setItem('treeflow_keep_place', '1'); }); await reload(B, 0);
  ok((await where(B)).task === 'One' && await B.evaluate(() => !sessionStorage.getItem('treeflow_keep_place')), 'the update button keeps the place, once');
  await B.evaluate(() => localStorage.removeItem('test_by_hand'));
  // away with the page left open
  const away = async (p, hours) => { // the clock jumps while the app is off screen, then it's back
    await p.evaluate((h) => { const real = window.__now || (window.__now = Date.now.bind(Date)); window.__skip = (window.__skip || 0) + h * 3600000; Date.now = () => real() + window.__skip; document.dispatchEvent(new Event('visibilitychange')); }, hours);
    await wait(250);
  };
  await wander(B); await away(B, 3);
  ok((await where(B)).task === 'One', '3 hours away keeps the place');
  ok((await where(B)).person === null, 'Everyone, once picked, stays until then');
  await B.evaluate((u) => { const s = window.TreeFlowApp.getState(); s.searchQuery = 'zzz'; s.personFilter = u; }, ua);
  await B.tap('.fab-add'); await wait(300); await B.fill('#task-title-input', 'Half written');
  await away(B, 4.1);
  w = await where(B);
  ok(w.view === 'today' && !w.task && w.q === '' && w.person === ub && w.filter === 'today', '4 hours away: back to the start');
  ok(await B.inputValue('#task-title-input') === 'Half written', 'a half-written task is still there');
  // the default view goes away
  await local(A, `st.views = st.views.filter(v => v.id !== 'today');`);
  ok(await until(() => B.evaluate(() => !window.TreeFlowApp.getState().views.some(v => v.id === 'today'))), 'default view deleted');
  await reload(B, 60);
  w = await until(() => is(B, 'view-timeline'));
  ok(w && !w.filter, 'then everyone starts on Timeline, Priority on All');
  ok(/permission-denied/.test(await B.evaluate(async () => { const T = window.__tfTeam; try { await T.fb.updateDoc(T.teamRef, { 'settings.start.view': 'x' }); return 'allowed'; } catch (e) { return e.code; } })), 'rules: a member cannot change it');
  B.errs = B.errs.filter(e => !/update time that is in the future/.test(e)); // from this test's fake clock
  await browser.close();
  A.errs = A.errs.filter(e => !/404/.test(e)); /* no server part here for Running cost */ done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
