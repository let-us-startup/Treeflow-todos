// The total above a list of today (Execute) is the person's number in the Team tab: subtasks that follow their parent's date,
// parents of subtasks in the same list, tasks over several days; and it says why when a view leaves something out.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ub = await uidOf(B), ua = await uidOf(A);
  const D = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); }; return { y: iso(-1), t: iso(0), n: iso(1), n3: iso(3), far: iso(20) }; });
  await local(A, `const n = Date.now(), D = a.D, b = a.ub, me = a.ua, ALL = [0,1,2,3,4,5,6]; let i = 0;
    const T = (id, x) => st.tasks.push(Object.assign({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: ++i, updatedAt: 1, order: i, assigneeUid: me, dueDate: '', estimateMin: 60 }, x));
    T('Late'  , { dueDate: D.y, estimateMin: 45 }); T('Today', { dueDate: D.t, estimateMin: null }); T('Tomorrow', { dueDate: D.n }); T('Undated');
    T('Theirs', { dueDate: D.y, assigneeUid: b }); T('Mine in theirs', { parentId: 'Theirs', estimateMin: 75 });
    T('Folder', { isFolder: true, dueDate: D.y, assigneeUid: null }); T('In a folder', { parentId: 'Folder', estimateMin: 10 });
    T('Parent', { dueDate: D.y, estimateMin: 600 }); T('Sub', { parentId: 'Parent', estimateMin: 20 }); T('Sub later', { parentId: 'Parent', dueDate: D.far, estimateMin: 30 });
    T('Only later subs', { dueDate: D.y }); T('Its sub', { parentId: 'Only later subs', dueDate: D.far, estimateMin: 5 });
    T('Four days', { startDate: D.t, dueDate: D.n3, estimateMin: 80 }); T('Started', { startDate: D.y, estimateMin: 15 }); T('Every day', { dueDate: D.y, repeatDays: ALL, estimateMin: 2 });
    T('Resting', { startDate: D.y, dueDate: D.n, dayDone: { _: n } }); T('Put aside', { dueDate: D.t, status: 'later', laterAt: { _: n } });
    T('Both', { dueDate: D.t, assigneeUid: null, assigneeUids: [b, me], doneBy: { [b]: n } }); T('Closed', { dueDate: D.t, completed: true, completedAt: n, completedBy: me });
    const v = (id, x) => st.views.push(Object.assign({ id, name: id, builtin: false, personal: true, groupByPrimary: 'timeline', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: true, flatView: false, selectedTagIds: [], dueFilter: [], statusFilter: [], hiddenGroups: [], groupHides: [], groupOpts: [] }, x));
    v('hides', { hiddenGroups: ['tomorrow', 'week', 'later', 'none'].map(k => ({ spec: 'timeline', key: 'timeline::' + k, label: k })), groupBySecondary: 'estimate' }); v('due', { dueFilter: ['today'], groupByPrimary: 'status' });`, { D, ub, ua });
  await wait(500);
  const flat = (t) => t.replace(/\s+/g, ' ').trim();
  const team = async () => { await A.click('#mode-team'); await wait(150); await A.click('#team-page [data-range="today"]'); await wait(200); return flat(await A.innerText(`#team-page .wl-card[data-person="${ua}"]`)); };
  const open = async (id) => { await A.click('#mode-execute'); await wait(150); await A.evaluate((n) => [...document.querySelectorAll('#views-bar .view-chip')].find(x => x.textContent.includes(n)).click(), id); await wait(300); await A.evaluate((u) => { window.TreeFlowApp.getState().personFilter = u; window.TreeFlowApp.render(); }, ua); await wait(250); };
  const total = async () => flat(await A.innerText('#view-total')), pill = (k) => A.$eval(`#task-output [data-bucket="${k}"] > .group-head-row .count-pill, #task-output [data-bucket="${k}"] .count-pill`, e => e.textContent), rows = (k) => A.$$eval(`#task-output [data-bucket="${k}"] .task-row`, e => e.map(x => x.dataset.taskId).join());
  const t = await team(); // Late 45, Today, Mine in theirs 75, In a folder 10, Sub 20, Only later subs, Four days 20, Started 15, Every day 2, Both 60
  ok(/10 to go · 4h 7m ?6 overdue ?1 not estimated/.test(t), 'Team tab: ' + t);
  for (const v of ['hides', 'due']) { await open(v); ok(await total() === '10 tasks · 4h 7m left', `${v}: the same: ` + await total()); await shot(A, 't243-' + v); await A.click('#view-total-set'); await wait(200); ok(!(await A.locator('.team-tab-note').count()), 'nothing to explain'); await A.click('#pick-backdrop .icon-btn'); await wait(200); }
  await open('hides'); ok(await pill('timeline::overdue') === '6' && await rows('timeline::overdue').then(x => /Mine in theirs/.test(x) && /In a folder/.test(x) && /Sub,|Sub$/.test(x) && !/Sub later|Theirs,/.test(x)), 'Overdue: 6, as in the Team tab: ' + await rows('timeline::overdue'));
  ok(/Parent due yesterday/.test(await A.innerText('#task-output .task-row[data-task-id="Mine in theirs"]')), 'the row says whose date it is');
  // Hidden for a few hours, or by its status: still in the total, not in the group's own number
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.snoozed = { Late: Date.now() + 36e5 }; s.tasks.filter(t => /^(Mine in theirs|Today)$/.test(t.id)).forEach(t => { t.status = 'discuss'; }); s.groupHides = [{ spec: '*', key: '*', hide: ['s:discuss'] }]; window.TreeFlowApp.render(); }); await wait(250);
  ok(await total() === '10 tasks · 4h 7m left' && await pill('timeline::overdue') === '4' && /1 To be discussed/.test(flat(await A.innerText('#task-output [data-bucket="timeline::overdue"]'))), 'hidden: ' + await total() + ' ' + await pill('timeline::overdue')); await shot(A, 't243-hidden');
  // A group left out on purpose: the totals differ, and the box says why
  await A.click('#view-total-set'); await wait(200); await A.locator('#pick-backdrop .group-switch', { hasText: 'Today' }).click(); await wait(250);
  ok(/The Team tab says 10 for today\. Not in this total: 4 left out by this view or its groups\./.test(await A.innerText('.team-tab-note')), await A.innerText('.team-tab-note')); await shot(A, 't243-why');
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
