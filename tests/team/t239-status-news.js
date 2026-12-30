// Status changes go to whoever made the task or does it, not to whoever changed it; milestones of someone's day go to the whole team, and can be muted.
const { chromium } = require('playwright'), http = require('http'), path = require('path');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
const { phone, openIt } = require('./push-phone'), PUSH = 8771;
(async () => {
  const phones = {}; http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', () => { const p = phones[q.url.slice(1)]; p.got.push(openIt(p, Buffer.concat(bits))); r.writeHead(201); r.end(); }); }).listen(PUSH);
  const { w, env, store, serve } = await require('./video-server')(); env.PUSH_TEST = `http://localhost:${PUSH}/`;
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  // Three phones: the owner's, the teammate's, and someone (c) who neither makes nor does anything
  const h = new Date().getUTCHours(), zone = (want) => { const d = ((want - h) % 24 + 24) % 24, o = d > 12 ? d - 24 : d; return o ? `Etc/GMT${o > 0 ? '-' : '+'}${Math.abs(o)}` : 'Etc/GMT'; };
  const put = (u, n, prefs = {}, z = zone(12)) => store.set(`push/${u}/x`, { buf: Buffer.from(JSON.stringify({ endpoint: phones[n].sub.endpoint, keys: phones[n].sub.keys, prefs: { day: false, task: true, comment: true, done: false, quiet: true, ...prefs }, zone: z })), at: new Date(), etag: 'x' });
  ['pa', 'pb', 'pc'].forEach(n => { phones[n] = phone(n, PUSH); }); put(a, 'pa'); put(b, 'pb'); put('c', 'pc');
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'members.c': { role: 'member', name: 'Cara Third', email: 'c@test.dev' } }));
  for (const P of [A, B]) { await until(() => P.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 3)); await P.context().route(/\/api\/push/, serve); }
  const pa = phones.pa.got, pb = phones.pb.got, pc = phones.pc.got, say = (l) => JSON.stringify(l.map(n => [n.title, n.body, n.tag])), clear = () => { pa.length = pb.length = pc.length = 0; };
  const today = `new Date().toLocaleDateString('en-CA')`, T = `const T = (id, o) => st.tasks.push({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: Date.now(), order: st.tasks.length, ...o });`;
  await local(A, `${T} for (const i of [1, 2, 3, 4]) T('d' + i, { assigneeUid: a.b, assigneeUids: [a.b], dueDate: ${today} }); T('both', { assigneeUids: [a.a, a.b], assigneeUid: a.a }); T('own', {}); T('par', { assigneeUid: a.b, assigneeUids: [a.b] }); T('kid', { parentId: 'par' });`, { a, b });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 8)); await wait(6500); clear();
  const set = (P, id, js) => local(P, `const t = st.tasks.find(t => t.id === a); ${js}; t.updatedAt = Date.now();`, id), quiet = async (ms = 6500) => { await wait(ms); };
  // An ordinary change
  await set(B, 'd1', `t.status = 'planning'`); await until(() => pa.length, 9000); await quiet(1500);
  ok(pa.length === 1 && pa[0].title === 'Dev moved a task to Planning' && pa[0].body === 'Task d1' && pa[0].task === 'd1', 'whoever made it: ' + say(pa)); ok(!pb.length && !pc.length, 'not whoever changed it, nobody else'); clear();
  await set(A, 'd1', `t.status = 'discuss'`); await until(() => pb.length, 9000); ok(pb.length === 1 && pb[0].title === 'Olivia moved a task to To be discussed' && !pa.length, 'whoever does it: ' + say(pb)); clear();
  // Changed twice: one. Changed back: none
  await set(B, 'd1', `t.status = 'planning'`); await wait(600); await set(B, 'd1', `delete t.status`); await until(() => pa.length, 9000); await quiet(1500); ok(pa.length === 1 && pa[0].title === 'Dev moved a task to Open', 'twice, quickly: only the last ' + say(pa)); clear();
  await set(B, 'd1', `t.status = 'planning'`); await wait(600); await set(B, 'd1', `delete t.status`); await quiet(); ok(!pa.length, 'and back again: nothing ' + say(pa));
  // First task: the follower gets both in one, the others the milestone
  await set(B, 'own', `t.status = 'review'`); await until(() => pa.length && pc.length, 9000); await quiet(1500);
  ok(pa.length === 1 && pa[0].title === 'Dev finished a task' && pa[0].body === 'Task own · In review\nDev finished their first task today' && !pa[0].team, 'made it: one with both ' + say(pa));
  ok(pc.length === 1 && pc[0].title === 'Dev finished their first task today' && pc[0].body === 'Task own' && pc[0].team && !pb.length, 'the team ' + say(pc)); clear();
  // 1 of 4: nothing for the team; 2 of 4: halfway; a further one: nothing; all: 100%
  await set(B, 'd1', `t.completed = true`); await until(() => pa.length, 9000); await quiet(1500); ok(pa.length === 1 && pa[0].body === 'Task d1' && !pc.length, '25%: only the follower ' + say(pa)); clear();
  await set(B, 'd2', `t.completed = true`); await until(() => pc.length, 9000); ok(pc.length === 1 && pc[0].title === "Dev is halfway through today's tasks", 'halfway ' + say(pc)); clear();
  await set(B, 'd2', `t.completed = false`); await until(() => pa.length, 9000); await quiet(1500); ok(pa.length === 1 && pa[0].title === 'Dev moved a task to Open' && !pc.length, 'opened again ' + say(pa)); clear();
  await set(B, 'd2', `t.completed = true`); await until(() => pa.length, 9000); await quiet(1500); ok(!pc.length && !/halfway/.test(pa[0].body), 'halfway comes once a day'); clear();
  await local(B, `st.tasks.filter(t => ['d3', 'd4'].includes(t.id)).forEach(t => { t.completed = true; t.updatedAt = Date.now(); })`); await until(() => pc.length && pa.length, 9000); await quiet(1500);
  ok(pc.length === 1 && pc[0].title === "Dev finished all of today's tasks 🎉", 'all ' + say(pc)); ok(pa.length === 1 && pa[0].title === 'Dev finished 2 tasks' && pa[0].body === "Task d3\nTask d4\nDev finished all of today's tasks 🎉", 'two at once: one ' + say(pa)); clear();
  // One more afterwards: not again. Its subtask closed along with it, and an old repeating one
  await local(B, `st.tasks.filter(t => ['par', 'kid'].includes(t.id)).forEach(t => { t.completed = true; t.updatedAt = Date.now(); })`); await until(() => pa.length, 9000); await quiet(1500); ok(pa.length === 1 && pa[0].body === 'Task par' && !pc.length, 'with its subtask: one, no milestone again ' + say(pa)); clear();
  await local(A, `${T} T('rep', { assigneeUid: a, assigneeUids: [a], repeatDays: [0,1,2,3,4,5,6], dueDate: '2020-01-01' });`, b); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.id === 'rep'))); ok(await B.evaluate((b) => JSON.stringify(window.TreeFlowApp.daySoFar(b)), b) === '{"done":4,"left":1}', 'a repeating one counts as today\'s'); await wait(6000); clear();
  await set(B, 'rep', `t.doneLog = [{ at: Date.now(), spentMs: 0, prevDue: '2020-01-01', prevStart: '', by: t.assigneeUid }]; t.dueDate = '2099-01-01'`); await until(() => pa.length, 9000); ok(pa.length === 1 && pa[0].title === 'Dev finished a task' && pa[0].body === 'Task rep · Done for today', 'a round of a repeating task ' + say(pa)); clear();
  // A shared task: a part, then for someone else
  await set(B, 'both', `t.doneBy = { ['${b}']: Date.now() }`); await until(() => pa.length, 9000); ok(pa.length === 1 && pa[0].title === 'Dev finished their part of a task', 'a part ' + say(pa)); clear();
  await set(A, 'both', `t.doneBy = null`); await until(() => pb.length, 9000); ok(pb[0].title === 'Olivia moved a task to Open' && pb[0].body === 'Task both · for Dev', 'for someone else ' + say(pb)); clear();
  // The owner's first one, finished by the owner; status off but team updates on: the milestone by itself. Team off: only the status
  put(b, 'pb', { status: false }); put('c', 'pc', { team: false }); await set(A, 'both', `t.doneBy = { ['${a}']: Date.now() }`); await until(() => pb.length, 9000); await quiet(1500);
  ok(pb.length === 1 && pb[0].title === 'Olivia finished their first task today' && pb[0].team && !pc.length && !pa.length, 'each switch by itself ' + say(pb)); clear();
  // Given for today together with a new status: one notification
  put(b, 'pb'); await local(A, `const t = st.tasks.find(t => t.id === 'own'); delete t.status; t.dueDate = ${today}; t.assigneeUid = a; t.assigneeUids = [a]; t.updatedAt = Date.now();`, b); await until(() => pb.length, 9000); await quiet(1500); ok(pb.length === 1 && pb[0].title === 'New task from Olivia', 'one change, one notification ' + say(pb)); clear();
  // Unfollowed: nothing about the status, the milestone still comes
  await A.evaluate(() => window.__tfTeam.setFollow('d1', false)); await until(() => { const o = store.get('push-unfollow/' + a); return o && /d1/.test(o.buf); }, 9000); store.delete('push-cheer/' + b);
  await set(B, 'd1', `t.completed = false`); await quiet(); ok(!pa.length, 'unfollowed: nothing ' + say(pa)); await set(B, 'd1', `t.completed = true`); await until(() => pa.length, 9000); await quiet(1500); ok(pa.length === 1 && pa[0].team, 'only the milestone ' + say(pa)); clear();
  // Night: the last milestone waits and says yesterday, the others don't come
  const cheer = (P, x) => P.evaluate((x) => window.__tfTeam.videoCall('POST', '', { items: [{ kind: 'cheer', task: 'd1', title: 'Late', ...x }] }, '/api/push'), x), held = () => [...store.keys()].filter(k => k.startsWith('push-held/c/')).length;
  put('c', 'pc', {}, zone(23)); await cheer(B, { who: b, day: '2026-01-01', done: 1, left: 9 }); ok(!held() && !pc.length, 'night: a first task is not kept'); await cheer(B, { who: b, day: '2026-01-01', done: 3, left: 0 }); ok(held() === 1 && !pc.length, 'all of them is');
  put('c', 'pc', {}, zone(12)); await w.morning(env); ok(pc.length === 1 && pc[0].title === "Dev finished all of yesterday's tasks", 'in the morning ' + say(pc)); clear();
  await cheer(B, { who: b, day: 'x', done: 1, left: 0 }); await cheer(B, { who: 'stranger', day: '2026-01-02', done: 1, left: 0 }); ok(!pc.length, 'nonsense: nothing');
  // The settings: opened from the notification's button
  await A.evaluate(() => { const t = window.__tfTeam; let c = { on: true, uid: t.user.uid }; window.PushManager = window.PushManager || function () {}; if (!('serviceWorker' in navigator)) Object.defineProperty(navigator, 'serviceWorker', { value: {} }); window.Notification = window.Notification || function () {}; Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    t.keepPush(c); t.pushOn = async (x) => { t.keepPush({ ...x, on: true }); return 'x'; }; return t.openAlerts(false, 'd1'); }); await wait(300);
  const M = '#push-modal .tm-body'; ok(/You came here from a team update[\s\S]*Open the task\s*Mute team updates/.test(await A.innerText(M)) && await A.isChecked('[data-push="team"]'), 'a tap: the settings, with Mute on top'); await shot(A, 't239-from');
  await A.tap('.push-mute'); await wait(200); ok(!(await A.isChecked('[data-push="team"]')) && await A.isChecked('[data-push="status"]') && /Team updates are off/.test(await A.innerText(M)), 'muted, the rest stays'); await shot(A, 't239-muted');
  await A.tap('.push-mute'); await wait(200); ok(await A.isChecked('[data-push="team"]'), 'on again'); await A.evaluate(() => window.__tfTeam.openAlerts(true, 'd1')); await wait(300); ok(!(await A.isChecked('[data-push="team"]')) && /off on this/.test(await A.innerText('#toast')), "the notification's own button mutes at once");
  await A.evaluate(() => window.__tfTeam.openPush()); await wait(100); ok(!await A.$('.push-from'), 'opened from the menu: just the switches'); await A.evaluate(() => window.__tfTeam.openAlerts(false, 'd1')); await wait(200); await A.tap('.push-about'); ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().focusedTaskId === 'd1' && !document.querySelector('#push-modal.open'))), 'Open the task');
  await done(A, B); await browser.close(); process.exit(process.exitCode || 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
