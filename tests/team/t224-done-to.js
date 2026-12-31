// "When done, move to": anyone picks where a task goes and whom to call; a teammate can't put it in another Done status, however they try, and is told to call whoever made it (with the Teams link).
const { chromium } = require('playwright');
const { ok, wait, until, uidOf, local, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B), box = '#togo-backdrop.open';
  await local(A, `st.statusList = [{ id: 'open', name: 'Open', color: '#94a3b8' }, { id: 'planning', name: 'Planning', color: '#3b82f6' }, { id: 'later', name: 'Later', color: '#14b8a6', later: true }, { id: 'review', name: 'In review', color: '#8b5cf6', done: true },
    { id: 'all', name: 'To test together', color: '#ec4899', done: true }, { id: 'now', name: 'To test immediately', color: '#ef4444', done: true }, { id: 'closed', name: 'Closed', color: '#10b981', done: true }];
    const T = (id, title, o) => st.tasks.push({ id, title, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: Date.now(), assigneeUid: a.ub, ...o });
    T('n2', 'Sounds', { doneTo: { id: 'all', call: false, by: a.ua } }); T('n3', 'Logo', {}); T('n4', 'Both', { assigneeUid: null, assigneeUids: [a.ua, a.ub], doneTo: { id: 'now', call: true, by: a.ua } });
    T('p', 'Parent', {}); T('k', 'Kid', { parentId: 'p', doneTo: { id: 'now', call: false, by: a.ua } }); T('q', 'Timed', { doneTo: { id: 'now', call: true, by: a.ua } }); T('old', 'Gone status', { doneTo: { id: 'nope', call: true, by: a.ua } });`, { ua, ub });
  for (const p of [A, B]) await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; s.showCompleted = true; s.promptTimeTag = false; window.TreeFlowApp.render(); });
  // The owner sets it, on a new task
  await A.click('#mode-plan'); await A.click('#fab-add-task'); await A.fill('#task-title-input', 'Notify'); await A.click('#sheet-more-chip');
  ok(/When done, move to/.test(await A.innerText('#more-doneto')) && !/🔒/.test(await A.innerText('#more-doneto')) && /As usual/.test(await A.innerText('#more-doneto')), 'More has the line, for everyone: no 🔒'); await A.click('#more-doneto'); await wait(150);
  const names = await A.$$eval('[data-togo] .pick-name', l => l.map(x => x.textContent)); ok(names.join() === 'As usual,Planning,Later,In review,To test together,To test immediately,Closed', 'every status but Open: ' + names);
  await A.click('[data-togo="now"]'); ok(await A.getAttribute('.togo-ask', 'aria-checked') === 'true' && (await A.$$('[data-togo]')).length === 1, 'the call is ticked for "immediately", only the choice stays'); await A.screenshot({ path: 'screenshots/t224-owner.png' });
  await A.fill('.togo-meet input', 'https://evil.example/teams.microsoft.com'); await A.press('.togo-meet input', 'Tab'); await wait(200); ok(/isn't a Microsoft Teams link/.test(await A.textContent('#toast')), 'another address is refused');
  await A.click('#pick-backdrop .pick-foot .btn-primary'); ok(/When done: To test immediately/.test(await A.innerText('#sheet-doneto-chip')), 'the box shows it'); await A.screenshot({ path: 'screenshots/t224-box.png' });
  await A.click('#btn-save-task'); await wait(300);
  await local(A, `const t = st.tasks.find(t => t.title === 'Notify'); t.assigneeUid = a; t.assigneeUids = null; t.updatedAt = Date.now();`, ub);
  const idOf = (p, title) => p.evaluate((x) => (window.TreeFlowApp.getState().tasks.find(t => t.title === x) || {}).id, title);
  ok(await until(async () => await B.evaluate((u) => { const s = window.TreeFlowApp.getState(), t = s.tasks.find(t => t.title === 'Notify'); return s.tasks.length === 8 && t && t.assigneeUid === u && t.doneTo && t.doneTo.id === 'now' && s.statusList; }, ub)), 'it reaches the teammate');
  const n1 = await idOf(B, 'Notify'), S = (p, id) => p.evaluate((id) => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === id); return { st: t.status || 'open', by: t.statusBy || null, done: !!t.completed, doneBy: t.doneBy || null }; }, id);
  await B.click('#mode-plan'); await wait(200);
  const open = async (p, id) => { await p.click(`.task-row[data-task-id="${id}"] .task-checkbox`); await wait(200); }, item = (n) => `#pick-backdrop.open .pick-item:has(.pick-name:text-is("${n}"))`, shut = async () => { await B.click(box + ' .icon-btn'); await wait(100); };
  // The teammate's list
  await open(B, n1); const rows = await B.$$eval('#pick-backdrop.open .pick-list > *', l => l.map(x => (x.classList.contains('togo-off') ? '-' : '') + (x.querySelector('.pick-name') || x).textContent));
  ok(rows.join('|').includes('Later|When you finish|To test immediately|Done|-In review|-To test together|-Closed'), 'the right one just above Done, the others dimmed: ' + rows); ok(/Then call Olivia/.test(await B.innerText(item('To test immediately'))), 'whoever made it is named'); await B.screenshot({ path: 'screenshots/t224-list.png' });
  await B.click(item('In review')); await wait(150); ok(/Olivia wants to check this task right away/.test(await B.innerText(box)) && (await S(B, n1)).st === 'open', 'In review: told why, nothing moved'); await B.screenshot({ path: 'screenshots/t224-stop.png' });
  await B.click(box + ' .togo-yes'); await wait(200); ok((await S(B, n1)).st === 'now' && /Now call Olivia/.test(await B.textContent('#toast')), 'one button moves it, then: call');
  await open(B, n1); await B.click(item('Closed')); await wait(150); ok(/It is already in/.test(await B.innerText(box)) && !(await S(B, n1)).done, 'Closed afterwards: the owner does that'); await shut();
  await open(B, n1); await B.click(item('Planning')); await wait(150); ok((await S(B, n1)).st === 'planning', 'an Active status is free');
  // The Teams link
  await A.click(`.task-row[data-task-id="${n1}"] [aria-label^="Edit"]`); await wait(300); await A.click('#sheet-doneto-chip'); await A.fill('.togo-meet input', 'Join: https://teams.microsoft.com/l/meetup-join/abc?x=1&y=2'); await A.press('.togo-meet input', 'Tab');
  ok(await until(() => B.evaluate(() => window.TreeFlowApp.team.meetLink() === 'https://teams.microsoft.com/l/meetup-join/abc?x=1&y=2')), 'the link reaches the team'); ok((await A.$$('.togo-other')).length === 1, 'one way to choose another'); await A.screenshot({ path: 'screenshots/t224-link.png' });
  await A.click('#pick-backdrop .pick-foot .btn-primary'); await A.click('#btn-save-task'); await wait(200);
  await open(B, n1); await B.click(item('To test immediately')); await wait(200); ok(await B.getAttribute(box + ' .togo-open', 'href') === 'https://teams.microsoft.com/l/meetup-join/abc?x=1&y=2' && await B.getAttribute(box + ' .togo-open', 'target') === '_blank' && /Now call Olivia/.test(await B.innerText(box)), 'picked right: call, with the meeting'); await B.screenshot({ path: 'screenshots/t224-call.png' }); await shut();
  // Without a call; without a rule; with a status that is gone
  await open(B, 'n2'); await B.click(item('Closed')); await wait(150); ok(/don't need to call/.test(await B.innerText(box)), 'no call asked'); await B.click(box + ' .togo-yes'); await wait(150); ok((await S(B, 'n2')).st === 'all' && !await B.$(box), 'moved, no call');
  await open(B, 'n3'); ok(!await B.$('#pick-backdrop.open .togo-off'), 'a usual task: nothing dimmed'); await B.click(item('In review')); await wait(150); ok((await S(B, 'n3')).st === 'review', 'and it goes to In review');
  await open(B, 'old'); ok(!await B.$('#pick-backdrop.open .togo-off'), 'its status was deleted: as usual'); await B.click('#pick-backdrop .icon-btn');
  // Shared: only my part, and still stopped
  await open(B, 'n4'); await B.click(item('Closed')); await wait(150); await B.click(box + ' .togo-yes'); await wait(150); let x = await S(B, 'n4'); ok(x.by && x.by[ub] === 'now' && !x.doneBy && !x.by[ua], 'shared: my part moves'); await shut();
  // In the Edit box
  await B.click('.task-row[data-task-id="q"] [aria-label^="Edit"]'); await wait(300); await B.click('#sheet-status-chip'); await wait(150); await B.click(item('In review')); await wait(150); await B.click(box + ' .togo-yes'); await wait(150); ok(/To test immediately/.test(await B.innerText('#sheet-status-chip')) && (await S(B, 'q')).st === 'open', 'the Edit box: chosen, not saved yet');
  await B.click('#sheet-doneto-chip'); await wait(100); ok(await B.isVisible('#pick-backdrop.open .togo-ask'), 'a teammate can open the choice from the label'); await B.click('#pick-backdrop .pick-foot .btn-primary');
  await B.click('#btn-save-task'); await wait(400); ok((await S(B, 'q')).st === 'now' && /Now call Olivia/.test(await B.innerText(box)), 'saved: then the call'); await shut();
  // Closing the parent, with the subtask still open: the subtask is stopped too, and stays where it goes
  await open(B, 'p'); await B.click(item('Closed')); await wait(200); await B.click('#subs-backdrop [data-sub="k"]'); await wait(150); ok(!!await B.$(box) && !(await S(B, 'k')).done, 'ticking the subtask is stopped'); await B.click(box + ' .togo-yes'); await wait(200);
  ok((await S(B, 'k')).st === 'now', 'it moves'); await B.click('#subs-backdrop .subs-done'); await wait(300); ok((await S(B, 'p')).done && !(await S(B, 'k')).done, 'the parent closes, the subtask waits for the owner');
  // The timer's Done
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(), t = s.tasks.find(t => t.id === 'q'); delete t.status; t.statusDoneAt = null; t.estimateMin = 5; t.updatedAt = Date.now(); window.TreeFlowApp.render(); });
  await B.click('.task-row[data-task-id="q"] [data-quick="est"]'); await B.click('.est-menu .est-start'); await wait(200); await B.evaluate(() => { window.TreeFlowApp.getState().timer.durationMs = 1; });
  const mark = '#td-actions button:has-text("Mark done")'; ok(await until(() => B.isVisible(mark)), 'the timer rings');
  await B.click(mark); await wait(300); ok(/Not .Closed. this time/.test(await B.innerText(box)) && !(await S(B, 'q')).done, "the timer's Mark done is stopped too"); await shut();
  // The owner is free
  await until(async () => (await S(A, n1)).st === 'now'); await open(A, n1); const all = await A.$('#pick-backdrop.open .togo-off'); if (await A.$(item('Closed'))) await A.click(item('Closed')); await wait(200); ok(!all && (await S(A, n1)).done && !await A.$(box), 'the owner closes it');
  ok(await until(async () => (await S(B, n1)).done), 'and the teammate sees it closed');
  // A teammate makes a task and picks the owner to call
  const last = () => B.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(t => t.title === 'Made by dev'); return t && { id: t.id, d: t.doneTo, by: t.createdBy }; });
  await B.click('#fab-add-task'); await B.fill('#task-title-input', 'Made by dev'); await B.click('#sheet-more-chip'); await B.click('#more-doneto'); await wait(150); await B.click('[data-togo="now"]'); await wait(100);
  const opts = await B.$$eval('.togo-who option', l => l.map(o => o.textContent)), note = () => B.innerText('#pick-backdrop .pick-note');
  ok(/^Dev Eloper \(you\) · made the task$/.test(opts[0]) && opts[1] === 'Olivia Owner' && opts.length === 2 && await B.inputValue('.togo-who') === '', 'whom to call: whoever made it, or someone else: ' + opts);
  ok(/You do this task, so Olivia is called/.test(await note()), 'nobody calls themselves: ' + await note()); ok(!await B.$('.togo-meet input'), 'the Teams link is the owner\'s'); await B.screenshot({ path: 'screenshots/t224-mate-default.png' });
  await B.selectOption('.togo-who', { label: 'Olivia Owner' }); await wait(100); ok(!/You do this task/.test(await note()) && /You can't choose any other Done status\. Olivia can\./.test(await note()), 'picked: ' + await note()); await B.screenshot({ path: 'screenshots/t224-mate.png' });
  await B.click('#pick-backdrop .pick-foot .btn-primary'); await B.click('#btn-save-task'); await wait(400); const m1 = await last(); ok(m1 && m1.d.id === 'now' && m1.d.who === ua && m1.d.by === ub, 'saved with the task');
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; window.TreeFlowApp.render(); const b = document.querySelector('#time-snackbar.show [aria-label]'); if (b) document.getElementById('time-snackbar').classList.remove('show'); });
  await open(B, m1.id); await B.click(item('Closed')); await wait(150); ok(/then call Olivia/.test(await B.innerText(box)), 'the maker does it: stopped, and told to call the one picked'); await shut();
  ok(await until(() => A.evaluate((id) => window.TreeFlowApp.getState().tasks.some(t => t.id === id && t.createdBy && t.doneTo), m1.id)), 'the owner has it');
  // Who may change it
  const edit = async (p, id) => { await p.click(`.task-row[data-task-id="${id}"] [aria-label^="Edit"]`); await wait(300); }, may = async (p) => { await p.click('#sheet-more-chip'); await wait(150); const r = !!await p.$('#pick-backdrop.open #more-doneto'); await p.click('#pick-backdrop .icon-btn'); return r; }, close = async (p) => { await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(300); };
  await edit(B, m1.id); ok(await may(B), 'the maker may change it'); await close(B); await edit(B, 'n3'); ok(await may(B), 'and anyone on a task someone else made'); await close(B);
  await edit(A, m1.id); await A.click('#sheet-doneto-chip'); await wait(150); ok(await A.inputValue('.togo-who') === ua, 'the owner sees who was picked'); await A.selectOption('.togo-who', { index: 0 }); await wait(100); ok(/Dev does this task, so you are called\. Dev can't choose any other Done status\. You can\./.test(await A.innerText('#pick-backdrop .pick-note')), 'back to the maker: ' + await A.innerText('#pick-backdrop .pick-note'));
  await A.click('#pick-backdrop .pick-foot .btn-primary'); await A.click('#btn-save-task'); ok(await until(async () => { const l = await last(); return l.d.by === ua && !l.d.who; }), 'the owner changed it'); await edit(B, m1.id); ok(await may(B), 'set by the owner: a teammate can still change it');
  await local(A, `const t = st.tasks.find(t => t.id === a); t.doneTo = { ...t.doneTo, id: 'all' }; t.updatedAt = Date.now();`, m1.id); await until(async () => (await last()).d.id === 'all'); await B.fill('#task-desc-input', 'More'); await B.click('#btn-save-task'); await wait(400); ok((await last()).d.id === 'all', 'saving something else keeps a newer choice');
  await edit(B, m1.id); await B.click('#sheet-doneto-chip'); await B.click('.togo-other'); await B.click('[data-togo=""]'); await B.click('#pick-backdrop .pick-foot .btn-primary'); await B.click('#btn-save-task'); await wait(400); ok(!(await last()).d && await until(() => A.evaluate((id) => !window.TreeFlowApp.getState().tasks.find(t => t.id === id).doneTo, m1.id)), 'and turns it off, for everyone');
  // The person to call may close it; and is the one told that it is finished
  await local(A, `st.tasks.push({ id: 'z', title: 'For dev to check', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: Date.now(), assigneeUid: a.ua, doneTo: { id: 'now', call: true, who: a.ub, by: a.ua } });`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.id === 'z' && t.createdBy)));
  const told = (p, id) => p.evaluate((id) => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === id), was = { ...t, status: 'open', completed: false }; return window.__tfTeam.newsOf({ ...t, status: 'now', completed: false }, was).filter(n => n.kind === 'status').map(n => n.u); }, id);
  ok((await told(A, 'z')).sort().join() === [ua, ub].sort().join(), 'told: whoever made it and the one to call'); ok((await told(A, 'n3')).sort().join() === [ua, ub].sort().join(), 'a usual task: whoever made it and does it');
  await open(B, 'z'); ok(!await B.$('#pick-backdrop.open .togo-off'), 'the one to call is free'); await B.click(item('Closed')); await wait(200); ok((await S(B, 'z')).done && !await B.$(box), 'and closes it');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
