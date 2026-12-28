// A comment you haven't read: 💬 on the row and the line on the card have a still dot until the comments are opened.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const badge = (p, id) => p.locator(`#task-output .task-row:has(.task-title-btn:text-is("${id}")) .comments-badge`).first();
const marked = (p, id) => badge(p, id).evaluate(e => e.classList.contains('unread') && getComputedStyle(e).animationName === 'none' && getComputedStyle(e, '::after').width === '6px').catch(() => false);
const say = (p, id, text) => p.evaluate(([i, t]) => window.TreeFlowApp.team.sendMessage(i, t), [id, text]);
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  for (const p of [A, B]) await local(p, "st.activeViewId = 'view-all'; st.personFilter = null;");
  await local(A, `const n = Date.now(), T = (id, title, m) => ({ id, title, description: '', dueDate: '', startDate: '', estimateMin: null, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, assigneeUid: null, ...m });
    st.tasks.push(T('dev', 'For Dev', { assigneeUid: a[1] }), T('mine', 'For me', { assigneeUid: a[0] }), T('old', 'Old one', { assigneeUid: a[1], commentCount: 1 }));`, [a, b]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  await say(A, 'dev', 'Will you do it, or someone else?');
  ok(await until(() => marked(B, 'For Dev')), "a still dot for the person the task is for");
  await wait(500);
  ok(await badge(A, 'For Dev').count() === 1 && !(await marked(A, 'For Dev')), 'not for the one who wrote it');
  ok(!(await marked(B, 'Old one')), 'comments from before stay still');
  await say(A, 'mine', 'Note to myself'); await until(() => badge(B, 'For me').count());
  ok(!(await marked(B, 'For me')), "not on a task that isn't theirs");
  await shot(B, 't181-row');
  // The card
  await B.locator('.task-title-btn:text-is("For Dev")').tap();
  ok(await until(() => B.locator('.cc-row.unread').count()), 'the line on the card has it too');
  await shot(B, 't181-card');
  await B.locator('#btn-focus-back').tap(); await wait(300);
  ok(await marked(B, 'For Dev'), 'opening only the task does not stop it');
  // Tapping the badge opens the comments
  await badge(B, 'For Dev').tap();
  ok(await until(() => B.isVisible('#comments-page.open')) && await until(async () => /Will you do it/.test(await B.innerText('#comments-page'))), 'tap: the comments open');
  await wait(300); await B.click('#comments-page .cp-head .btn');
  ok(await until(async () => !(await marked(B, 'For Dev'))) && await B.evaluate(() => !window.TreeFlowApp.getState().focusedTaskId), 'read: it stops, still in the list');
  // Another comment, also while the comments are open; other devices
  await say(A, 'dev', 'Any news?'); ok(await until(() => marked(B, 'For Dev')), 'a new one: the dot is back');
  await badge(B, 'For Dev').tap(); await until(() => B.isVisible('#comments-page.open')); await wait(300);
  await say(A, 'dev', 'Hello?'); await until(async () => /Hello\?/.test(await B.innerText('#comments-page'))); await wait(400);
  await B.click('#comments-page .cp-head .btn'); await wait(400);
  ok(!(await marked(B, 'For Dev')), 'what comes in while reading counts as read');
  await say(B, 'dev', 'Yes, today'); ok(await until(() => marked(A, 'For Dev')), 'the answer is new for the one who made the task');
  await B.evaluate(() => localStorage.removeItem('treeflow_team_seen')); await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.seen)); await wait(600);
  ok(!(await marked(B, 'For Dev')), 'still read after a reload');
  ok(await B.evaluate(async () => { const T = window.__tfTeam, d = await T.fb.getDocFromServer ? 1 : 1, x = await T.fb.getDoc(T.fb.doc(T.db, 'users', T.user.uid, 'prefs', 'seen')); return d && x.data().seen.dev > 0; }), 'kept with the person, for their other devices');
  // Deleted before it was read
  await say(A, 'old', 'Wrong one'); await until(() => marked(B, 'Old one'));
  const id = await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'old').lastComment.id);
  await A.evaluate((i) => window.TreeFlowApp.team.deleteMessage('old', i), id);
  ok(await until(async () => !(await marked(B, 'Old one'))), 'deleted: it stops');
  // Less motion
  await A.emulateMedia({ reducedMotion: 'reduce' });
  ok(await badge(A, 'For Dev').evaluate(e => getComputedStyle(e).animationName === 'none' && e.classList.contains('unread')), 'phones with less motion: the same');
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
