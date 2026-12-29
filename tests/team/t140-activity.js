// Activity in a team: who did what, live; the person filter; comments; the task's chat page; the rules.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now(); const t = (id, x) => ({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: n - 1000, updatedAt: n, dueDate: '', ...x });
    st.tasks.push(t('p', { title: 'Chat page' }), t('t1', { title: 'Scroll bug', parentId: 'p', estimateMin: 60, assigneeUid: a.ub }), t('t2', { title: 'Sound', parentId: 'p' }), t('x', { title: 'Throwaway' }), t('both', { title: 'Do together', assigneeUids: [a.ub, a.ua], assigneeUid: null }));`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 5));
  const show = (p, who = null) => p.evaluate((who) => { const s = window.TreeFlowApp.getState(); s.personFilter = who; s.focusedTaskId = null; window.TreeFlowApp.render(); document.getElementById('mode-recent').click(); s.personFilter = who; document.querySelector('[data-act-type="all"]').click(); }, who);
  const list = (p) => p.$$eval('.act-row', e => e.map(r => r.innerText.replace(/\s*\n\s*/g, ' / ')));
  const has = (p, re) => until(async () => (await list(p)).some(x => re.test(x)));
  await show(A); await show(B);
  // Dev works; the owner watches it live
  const ch = (p, id, src) => local(p, `const t = st.tasks.find(t => t.id === a); ${src}; t.updatedAt = Date.now();`, id);
  await ch(B, 't2', `t.dueDate = '2030-01-05'; t.estimateMin = 30; t.title = 'Notification sound'`);
  ok(await has(A, /^Notification sound \/ Renamed from “Sound” · Due → Jan 5, 2030 · Estimate → 30m \/ Dev · .* in Chat page$/), 'one line per save, live for the owner: ' + (await list(A)).join(' || '));
  await ch(A, 't2', `t.assigneeUid = '${ub}'`);
  ok(await has(B, /Person → Dev \/ Olivia/), 'assigning');
  await ch(B, 't1', `t.completed = true`);
  ok(await has(A, /^Scroll bug \/ Dev · [^/]* · 1h · in Chat page$/), 'finished by Dev');
  ok(/✓ 1 completed · 1h of work · \+ 5 created/.test(await A.textContent('.act-sum')), 'day total: ' + await A.textContent('.act-sum'));
  await ch(B, 'both', `t.doneBy = { '${ub}': Date.now() }`);
  ok(await has(A, /^Do together \/ Dev · /), 'a shared task counts for the person who finished their part');
  await local(A, `st.tasks = st.tasks.filter(t => t.id !== 'x');`);
  ok(await has(B, /^Throwaway \/ Deleted \/ Olivia/), 'deleted');
  // person = who did it
  await show(A, ub); await wait(300);
  const l = await list(A);
  ok(l.length && l.every(x => /Dev/.test(x) && !/Olivia|You/.test(x)) && /✓ 2 completed/.test(await A.textContent('.act-sum')), 'person filter: only what Dev did: ' + l.join(' || '));
  await show(A);
  // reopen: leaves Completed, joins Changed
  await ch(B, 't1', `t.completed = false`);
  ok(await has(A, /^Scroll bug \/ Reopened \/ Dev/) && await until(async () => !(await list(A)).some(x => /^Scroll bug \/ Dev · [^/]* · 1h/.test(x))), 'reopened');
  // comments
  await B.evaluate(() => { const ta = document.createElement('textarea'); ta.value = 'Fixed on old phones <b>too</b>'; return window.__tfTeam.addComment(ta, 't1'); });
  ok(await has(A, /^Scroll bug \/ Fixed on old phones <b>too<\/b> \/ Dev/), 'comment shows in Activity');
  await shot(A, 'activity-team');
  await A.tap('[data-act-type="comment"]'); await wait(150);
  ok(await A.locator('.cm-row').count() === 1 && !(await list(A)).length, 'Comments only');
  await A.tap('.cm-row'); await until(() => A.isVisible('#comments-page .st-comment'));
  await A.fill('#comments-page textarea', 'Great, thanks'); await A.press('#comments-page textarea', 'Enter');
  await until(async () => (await A.$$('#comments-page .st-comment')).length === 2);
  const chat = await A.$$eval('#comments-page .st-list > *', e => e.map(x => (x.classList.contains('mine') ? 'mine: ' : '') + x.innerText.replace(/\s*\n\s*/g, ' / ')));
  console.log(chat);
  ok(chat[0] === 'Today' && /^You created this task/.test(chat[1]) && /^Dev completed it/.test(chat[2]) && /^Dev reopened it/.test(chat[3]) && /Fixed on old phones/.test(chat[4]) && /^mine: .*Great, thanks/.test(chat[5]) && chat.length === 6, 'chat: comments with what happened in between, in order');
  await shot(A, 'chat-page');
  // deleting a comment takes it out of Activity too
  A.once('dialog', d => d.accept());
  await A.tap('#comments-page .st-comment.mine .st-del');
  await until(async () => (await A.$$('#comments-page .st-comment')).length === 1);
  await A.tap('#comments-page .cp-head .btn'); await A.tap('[data-act-type="all"]');
  ok(await until(async () => !(await list(A)).some(x => /Great, thanks/.test(x))), 'deleted comment leaves Activity');
  // stops listening elsewhere
  await A.tap('#mode-plan'); await wait(200);
  ok(await A.evaluate(() => window.__tfTeam.act == null), 'listens only while Activity is open');
  // rules
  const entry = (x) => `return f.setDoc(f.doc(f.collection(T.teamRef, 'activity')), { at: Date.now(), by: T.user.uid, byName: 'x', type: 'changed', taskId: 't1', title: 'x', text: 'x', ${x} })`;
  ok(await direct(B, entry('')) === 'allowed' && await direct(B, entry(`by: '${ua}'`)) === 'permission-denied' && await direct(B, entry('extra: 1')) === 'permission-denied', 'rules: only your own entries');
  const first = `const q = await f.getDocs(f.collection(T.teamRef, 'activity')); const d = q.docs.find(d => d.data().type !== 'comment' && d.data().by === T.user.uid);`;
  ok(await direct(B, first + `return f.updateDoc(d.ref, { text: 'y' })`) === 'permission-denied' && await direct(B, first + `return f.deleteDoc(d.ref)`) === 'permission-denied', 'rules: nobody rewrites history');
  // rules not updated yet: work goes on, Activity says what to do
  await A.evaluate(() => { const T = window.__tfTeam, c = T.fb.collection; T.fb = { ...T.fb, collection: (r, ...p) => c(r, ...p.map(x => (x === 'activity' ? 'activity_off' : x))) }; });
  await ch(A, 't2', `t.estimateMin = 45`);
  ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 't2').estimateMin === 45)), 'old rules: tasks still save');
  await show(A);
  ok(await until(async () => /paste the latest firestore\.rules/.test(await A.textContent('#task-output'))) && /4 created/.test(await A.textContent('.act-sum')), 'old rules: a note, and what the tasks tell');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
