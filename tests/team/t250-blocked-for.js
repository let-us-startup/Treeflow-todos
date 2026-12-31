// "When done, move to": only whoever does the task is stopped. Everyone else (whoever made it too) is free, and sees for whom the other Done statuses are blocked.
const { chromium } = require('playwright');
const { ok, wait, until, uidOf, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B), box = '#togo-backdrop.open', us = 'uid-asha', L = '#pick-backdrop.open ';
  await A.evaluate((u) => { const T = window.__tfTeam; return T.fb.updateDoc(T.teamRef, { ['members.' + u]: { name: 'Asha Third', email: 'asha@test.dev', role: 'member' } }); }, us);
  await until(async () => (await Promise.all([A, B].map(p => p.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 3)))).every(Boolean));
  const T = `const T = (id, title, o) => st.tasks.push({ id, title, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: Date.now(), ...o }), R = (who) => ({ id: 'now', call: true, who, by: a.ua });`;
  await local(A, `st.statusList = [{ id: 'open', name: 'Open', color: '#94a3b8' }, { id: 'review', name: 'In review', color: '#8b5cf6', done: true }, { id: 'now', name: 'To test immediately', color: '#ef4444', done: true }, { id: 'closed', name: 'Closed', color: '#10b981', done: true }]; ${T}
    T('dev', 'For Dev', { assigneeUid: a.ub, doneTo: R(null) }); T('asha', 'For Asha', { assigneeUid: a.us, doneTo: R(null) }); T('none', 'For nobody yet', { doneTo: R(null) }); T('both', 'For two', { assigneeUids: [a.ub, a.us], doneTo: R(null) }); T('mine', 'For Olivia', { assigneeUid: a.ua, doneTo: R(null) }); T('plain', 'No rule yet', { assigneeUid: a.ub });`, { ua, ub, us });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 6 && window.TreeFlowApp.getState().statusList));
  await local(B, `${T} T('made', 'Dev made it', { doneTo: R(a.ua) }); T('self', 'Dev made and does it', { assigneeUid: a.ub, doneTo: R(null) });`, { ua, ub, us });
  ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.filter(t => t.createdBy).length === 8)), 'all tasks are there');
  await local(A, `const t = st.tasks.find(t => t.id === 'made'); t.assigneeUid = a; t.updatedAt = Date.now();`, us); // giving it to someone else is the owner's
  ok(await until(() => B.evaluate((u) => window.TreeFlowApp.getState().tasks.find(t => t.id === 'made').assigneeUid === u, us)), 'the owner gives it to Asha');
  for (const p of [A, B]) { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; s.showCompleted = true; s.promptTimeTag = false; window.TreeFlowApp.render(); }); await p.click('#mode-plan'); }
  await wait(200);
  const item = (n) => `${L}.pick-item:has(.pick-name:text-is("${n}"))`, shut = async (p) => { await p.click(L + '.icon-btn'); await wait(150); };
  const open = async (p, id) => { await p.click(`.task-row[data-task-id="${id}"] .task-checkbox`); await wait(200); return { off: (await p.$$(L + '.togo-off')).length, t: (await p.innerText(L)).replace(/\s*\n\s*/g, '|') }; };
  const closed = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id).completed, id);
  // The owner, who made it
  let x = await open(A, 'dev'); ok(!x.off && /When Dev finishes\|To test immediately\|Then Dev calls you\|Done\|Blocked for Dev, not for you\|In review/.test(x.t), 'the owner sees for whom, nothing dimmed: ' + x.t); await shot(A, 't250-owner'); await shut(A);
  x = await open(A, 'none'); ok(!x.off && /When it's finished\|To test immediately\|Then they call you\|Done\|Blocked for whoever does this task, not for you/.test(x.t), 'nobody has it yet: ' + x.t); await shut(A);
  x = await open(A, 'mine'); ok(!x.off && !/Blocked/.test(x.t), 'only the owner does it: nobody is blocked, no line'); await shut(A);
  x = await open(A, 'both'); ok(/The other Done statuses are blocked for Dev and Asha, not for you/.test(x.t), 'two people: ' + x.t); await shot(A, 't250-both'); await A.click(L + '.pick-item:has-text("Asha")'); await wait(200); ok(/Blocked for Dev and Asha, not for you/.test(await A.innerText(L)), 'and in the status of one of them'); await shut(A);
  // A teammate who does it, made by the owner or by themselves
  x = await open(B, 'dev'); ok(x.off === 2 && /When you finish/.test(x.t) && !/Blocked for/.test(x.t), 'whoever does it is stopped: ' + x.t); await shut(B);
  x = await open(B, 'self'); ok(x.off === 2 && /Then call Olivia/.test(x.t), 'also when they made it themselves'); await shut(B);
  x = await open(B, 'none'); ok(x.off === 2, 'nobody has it yet: a teammate is stopped'); await shut(B);
  // Whoever made it for someone else, with another person to call
  x = await open(B, 'made'); ok(!x.off && /When Asha finishes\|To test immediately\|Then Asha calls Olivia\|Done\|Blocked for Asha, not for you/.test(x.t), 'whoever made it is free, and sees for whom: ' + x.t); await shot(B, 't250-maker'); await B.click(item('Closed')); await wait(250); ok(await closed(B, 'made') && !await B.$(box), 'and can close it');
  // A teammate who neither made it nor does it
  x = await open(B, 'asha'); ok(!x.off && /Blocked for Asha, not for you/.test(x.t), 'someone else is free too: ' + x.t); await B.click(item('In review')); await wait(250); ok(await B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'asha').status) === 'review' && !await B.$(box), 'and it moves');
  // In the task box, before saving
  await A.click('.task-row[data-task-id="plain"] [aria-label^="Edit"]'); await wait(300); await A.click('#sheet-more-chip'); await A.click('#more-doneto'); await A.click('[data-togo="now"]'); await wait(100);
  ok(/^Dev can't choose any other Done status\. You can\.$/.test(await A.innerText(L + '.pick-note')), 'the choice names them: ' + await A.innerText(L + '.pick-note')); await A.click('#pick-backdrop .pick-foot .btn-primary'); await A.click('#sheet-status-chip'); await wait(200); ok(/Blocked for Dev, not for you/.test(await A.innerText(L)), 'the status box follows what was just chosen'); await shut(A); await A.click('#btn-save-task'); await wait(300);
  await B.click('#fab-add-task'); await B.fill('#task-title-input', 'New'); await B.click('#sheet-more-chip'); await B.click('#more-doneto'); await B.click('[data-togo="now"]'); await wait(100); ok(/You can't choose any other Done status\. Olivia can\./.test(await B.innerText(L + '.pick-note')), 'your own new task: ' + await B.innerText(L + '.pick-note'));
  await B.click('#pick-backdrop .pick-foot .btn-primary'); await B.click('#sheet-status-chip'); await wait(200); ok((await B.$$(L + '.togo-off')).length === 2, 'and its status box, while making it'); await shut(B);
  // The owner closes it without a stop
  await open(A, 'dev'); await A.click(item('Closed')); await wait(250); ok(await closed(A, 'dev') && !await A.$(box), 'the owner can close it');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
