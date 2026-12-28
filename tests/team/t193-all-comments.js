// Activity → Comments: a row for each task with its latest comment, unread first; the dot on Activity.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  const say = (p, id, text) => p.evaluate(([i, t]) => window.TreeFlowApp.team.sendMessage(i, t), [id, text]);
  const dot = (p) => p.$eval('#mode-recent', e => e.classList.contains('news')), chip = (p) => p.innerText('[data-act-type="comment"]');
  const part = (p, sel) => p.$$eval(sel, l => l.map(r => r.querySelector('.cm-title').textContent + ' | ' + r.querySelector('.cm-text').innerText)), news = (p) => part(p, '.cm-row.new'), old = (p) => part(p, '.cm-row:not(.new)');
  const go = async (p) => { await p.click('#mode-recent'); await p.click('[data-act-type="comment"]'); await wait(300); }, text = (p) => p.innerText('#task-output').then(t => t.replace(/\s+/g, ' '));
  const pick = (p, who) => p.evaluate((w) => { window.TreeFlowApp.getState().personFilter = w; window.TreeFlowApp.render(); }, who);
  await local(A, `const n = Date.now(), T = (id, title, m) => ({ id, title, description: '', dueDate: '', startDate: '', estimateMin: null, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, assigneeUid: null, ...m });
    st.tasks.push(T('pay', 'Fix payment page', { assigneeUid: a[1] }), T('home', 'Homepage banner', { assigneeUid: a[1] }), T('mine', 'Call the bank', { assigneeUid: a[0] }), T('quiet', 'No comments here', {}));
    for (let i = 0; i < 25; i++) st.tasks.push(T('x' + i, 'Extra ' + i, { assigneeUid: a[0], commentCount: 1 }));`, [a, b]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 29)); await pick(A, null); await pick(B, null);
  // Comments from before tasks kept their latest one
  ok(await direct(A, `for (let i = 0; i < 25; i++) await f.setDoc(f.doc(T.teamRef, 'tasks', 'x' + i, 'comments', 'c'), { text: 'Old words ' + i, by: T.user.uid, byName: 'Olivia Owner', at: Date.now() - (i + 2) * 86400000 });`) === 'allowed', 'old comments');
  ok(!(await dot(B)), 'nothing new: no dot'); await go(B);
  ok(await until(async () => (await old(B)).length === 20) && (await old(B))[0] === 'Extra 0 | Olivia: Old words 0' && /You've read everything/.test(await text(B)), 'older comments, the newest first, 20 at a time: ' + (await old(B))[0]);
  await B.click('#cm-older'); ok(await until(async () => (await old(B)).length === 25) && !(await B.locator('#cm-older').count()), 'Show older comments'); await B.click('#mode-plan');
  // New ones
  await say(A, 'pay', 'Which button do you mean?'); await say(A, 'pay', 'The blue one?'); await wait(20); await say(A, 'home', 'Please check <b>this</b>'); await say(A, 'mine', 'A note to myself');
  ok(await until(() => dot(B)) && await B.$eval('#mode-recent', e => getComputedStyle(e, '::after').width === '6px' && getComputedStyle(e).animationName === 'none') && !(await dot(A)), 'a still dot on Activity, not for the one who wrote'); await shot(B, 'cm-1');
  await go(B); ok(await until(async () => (await news(B)).join('; ') === 'Homepage banner | Olivia: Please check <b>this</b>; Fix payment page | Olivia: The blue one?'), 'new ones first, one row for each task: ' + (await news(B)).join('; '));
  ok(await chip(B) === 'Comments 2' && /NEW · 2/i.test(await text(B)) && (await old(B))[0] === 'Call the bank | Olivia: A note to myself', "counted; someone else's task is under Earlier"); await wait(200); await shot(B, 'cm-2');
  ok(await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
  // The person picked: comments on their tasks
  await pick(B, [b]); await wait(200); ok((await news(B)).length === 2 && !(await old(B)).length, 'me: comments on my tasks, not the ones I wrote');
  await pick(B, [a]); await wait(200); ok(!(await news(B)).length && (await old(B)).length === 20 && await dot(B), 'another person: comments on theirs; the dot stays'); await pick(B, null);
  // Opening one reads it
  await B.click('.cm-row.new >> nth=0'); ok(await until(async () => B.isVisible('#comments-page.open') && /Please check/.test(await B.innerText('#comments-page'))), 'a tap opens the comments');
  await wait(400); await B.click('#comments-page .cp-head .btn'); ok(await until(async () => (await news(B)).length === 1) && (await chip(B)) === 'Comments 1' && (await old(B)).some(x => /^Homepage banner/.test(x)), 'read: under Earlier');
  // Mark all read, and Undo
  await say(A, 'home', 'One more'); await until(async () => (await news(B)).length === 2); await B.click('#cm-read');
  ok(await until(async () => !(await news(B)).length) && await chip(B) === 'Comments' && !(await dot(B)) && /You've read everything/.test(await text(B)), 'Mark all read'); await shot(B, 'cm-3');
  await wait(500); await B.click('#toast button'); ok(await until(async () => (await news(B)).length === 2) && await dot(B), 'Undo'); await wait(500); ok((await news(B)).length === 2, 'and it stays so');
  await B.click('#cm-read'); await wait(800); await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.seen)); await wait(500); ok(!(await dot(B)), 'still read after a reload');
  // An answer, live; and a deleted one
  await go(A); await say(B, 'pay', 'Yes, the blue one'); ok(await until(async () => (await news(A)).join() === 'Fix payment page | Dev: Yes, the blue one') && await dot(A), 'the one who made the task gets the answer: ' + (await news(A)).join());
  const id = await B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'pay').lastComment.id); await B.evaluate((i) => window.TreeFlowApp.team.deleteMessage('pay', i), id);
  ok(await until(async () => !(await news(A)).length && (await old(A)).some(x => x === 'Fix payment page | You: The blue one?')) && !(await dot(A)), 'deleted: the one before it shows');
  await done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
