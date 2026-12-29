// Whoever made a task is notified of its comments, until they unfollow it (comments page and Edit box). A tag always comes.
const { chromium, devices } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const http = require('http'), { phone, openIt } = require('./push-phone'), PUSH = 8771;
(async () => {
  const phones = {}; http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', () => { const n = q.url.slice(1); phones[n].got.push(openIt(phones[n], Buffer.concat(bits))); r.writeHead(201); r.end(); }); }).listen(PUSH);
  const { env, store, serve } = await require('./video-server')(); env.PUSH_TEST = `http://localhost:${PUSH}/`;
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  for (const [P, u, n] of [[A, a, 'pa'], [B, b, 'pb']]) { await P.context().route(/\/api\/push/, serve); const p = phones[n] = phone(n, PUSH); store.set(`push/${u}/x`, { buf: Buffer.from(JSON.stringify({ endpoint: p.sub.endpoint, keys: p.sub.keys, prefs: { day: false, task: false, comment: true, done: false, quiet: false }, zone: 'Asia/Kolkata' })), at: new Date() }); }
  // A made both; 'Given' is B's work, 'Both' is for the two of them
  await local(A, `const T = (id, who) => ({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, assigneeUids: who, assigneeUid: who[0] }); st.tasks.push(T('Given', [a[1]]), T('Both', a));`, [a, b]); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  const F = '#comments-page .follow-btn', open = (p, id) => p.evaluate((i) => window.TreeFlowApp.team.openComments(i), id), say = (p, id, t) => p.evaluate(async ([i, t]) => { await window.TreeFlowApp.team.sendMessage(i, t); await window.__tfTeam.sendNews(); }, [id, t]), got = phones.pa.got, off = () => { const o = store.get('push-unfollow/' + a); return o ? JSON.parse(o.buf).join() : ''; };
  await say(B, 'Given', 'Which logo?'); ok(await until(() => got.length === 1) && got[0].body === 'Which logo?', 'who made it is told');
  await open(A, 'Given'); ok(await A.innerText(F) === 'Unfollow' && await A.evaluate(() => { const r = document.querySelector('#comments-page .follow-btn').getBoundingClientRect(), t = document.querySelector('#comments-page .cp-titles').getBoundingClientRect(); return r.right > innerWidth - 24 && r.right <= innerWidth && r.top < 70 && r.height >= 40 && t.right <= r.left + 1; }), 'Unfollow at the top right'); await shot(A, 't216-page');
  await open(B, 'Given'); ok(!(await B.isVisible(F)), 'not for who only got the task: they always hear of it');
  await A.tap(F); ok(await A.innerText(F) === 'Follow' && /Unfollowed: no more comment notifications/.test(await A.innerText('#toast')), await A.innerText('#toast')); await shot(A, 't216-off'); ok(await until(() => off() === 'Given', 9000), 'the server knows');
  await say(B, 'Given', 'No answer needed'); await say(B, 'Both', 'Another task'); ok(await until(() => got.length === 2) && got[1].body === 'Another task', 'nothing from the unfollowed one, the other still comes: ' + got.map(g => g.body)); ok(await A.evaluate(() => window.__tfTeam.unread(window.__tfTeam.remoteTasks.get('Both'))), 'the dot in TreeFlow stays');
  const name = await A.evaluate(() => window.__tfTeam.user.displayName); await say(B, 'Given', `@${name} please look`); ok(await until(() => got.length === 3) && /please look/.test(got[2].body), 'a tag still comes');
  await say(A, 'Given', 'For you'); ok(await until(() => phones.pb.got.length === 1), 'who has the task is told as before');
  // Kept after a reload; the same button in the Edit box, and back on
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.unfollowed.has('Given')), 15000);
  await A.evaluate(() => window.TreeFlowApp.openTask('Given')); await A.locator('#focused-root-edit-btn').tap(); const S = '#sheet-team .follow-btn'; ok(await until(() => A.isVisible(S)) && await A.innerText(S) === 'Follow', 'in the Edit box too, still off'); await A.locator(S).scrollIntoViewIfNeeded(); await shot(A, 't216-sheet');
  await A.locator(S).tap(); ok(await A.innerText(S) === 'Unfollow' && await until(() => off() === '', 9000), 'followed again'); await say(B, 'Given', 'Back'); ok(await until(() => got.length === 4) && got[3].body === 'Back', 'and it comes again');
  await A.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(400); await A.setViewportSize({ width: 1200, height: 800 }); await open(A, 'Both'); await shot(A, 't216-wide'); ok(await A.isVisible(F), 'also on a computer');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
