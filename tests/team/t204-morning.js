// The notification at 8 in the morning: how many tasks today, the time planned, and their names. The real worker/push.js and sw.js.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { ok, wait, until, local, gateText, uidOf, done, OWNER } = require('./helpers'), { phone, openIt } = require('./push-phone');
const PORT = 8771, PUSH = 8772, HOME = `http://localhost:${PORT}/?emulator=1&owner=${OWNER}`;
(async () => {
  let down = false; const ph = phone('mine', PUSH), dev = phone('dev', PUSH), all = { mine: ph, dev };
  http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', () => { if (down) { r.writeHead(503); return r.end(); } const p = all[q.url.slice(1)]; p.got.push(openIt(p, Buffer.concat(bits))); r.writeHead(201); r.end(); }); }).listen(PUSH);
  const { w, env, store, listen } = await require('./video-server')(); env.PUSH_TEST = `http://localhost:${PUSH}/`; await listen(PORT);
  const browser = await chromium.launch({ channel: 'chromium' }), ctx = await browser.newContext({ ...devices['Pixel 7'] });
  await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.0\/(firebase-[a-z]+\.js)$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(process.env.FIREBASE_SDK_DIR, route.request().url().split('/').pop())) }));
  await ctx.addInitScript(() => { try { localStorage.setItem('treeflow_team_seen', String(Date.now())); localStorage.setItem('treeflow_push_asked', '1'); sessionStorage.setItem('treeflow_keep_place', '1'); } catch (_) {} });
  await ctx.grantPermissions(['notifications'], { origin: `http://localhost:${PORT}` });
  const A = await ctx.newPage(); A.errs = []; A.on('pageerror', e => A.errs.push(e.message)); await A.goto(HOME); await until(async () => /Sign in/.test(await gateText(A)), 15000);
  await A.evaluate((e) => window.__tfTestSignIn(e, 'Olivia Owner'), OWNER); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); const a = await uidOf(A);
  await A.evaluate(() => { window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'members.dev': { name: 'Dev', email: 'd@test.dev', role: 'developer' } }); }); await until(() => A.evaluate(() => !!window.__tfTeam.teamData.members.dev));
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); }, today = iso(0), next = iso(1), wd = (n) => new Date(iso(n) + 'T00:00').getDay();
  await local(A, `const [me, today, next, past, wd] = a; let i = 0; const T = (id, m) => st.tasks.push({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: ++i, updatedAt: 1, order: i, assigneeUids: [me], assigneeUid: me, dueDate: today, estimateMin: 60, ...m });
    T('One'); T('Two', { estimateMin: 90 }); T('First', { estimateMin: null, prioRank: 1 }); T('Late', { dueDate: past }); T('Done', { completed: true, completedAt: 1 }); T('No date', { dueDate: '' }); T('Tomorrow', { dueDate: next });
    T('Parent', { estimateMin: null, dueDate: today }); T('Part A', { parentId: 'Parent', dueDate: '', estimateMin: 30, assigneeUids: [], assigneeUid: null }); T('Part B', { parentId: 'Parent', dueDate: '', estimateMin: 30, assigneeUids: ['dev'], assigneeUid: 'dev' });
    T('Daily', { estimateMin: 15, repeatDays: [0, 1, 2, 3, 4, 5, 6] });`, [a, today, next, iso(-1), wd(0)]);
  const plan = await A.evaluate(() => window.TreeFlowApp.dayPlan(14)), d = plan[a][today];
  ok(d.n === 6 && d.late === 1 && d.min === 60 + 90 + 60 + 30 + 15 && d.list.join() === 'First,Late,One,Two,Part A,Daily', 'today: priority first, then overdue; not done or undated: ' + JSON.stringify(d));
  ok(plan.dev[today].n === 1 && plan.dev[today].list[0] === 'Part B', 'a part for somebody else is theirs'); ok(plan[a][next].list.join() === 'First,One,Two,Late,Part A,Daily,Tomorrow' && plan[a][next].min === 315 && plan[a][next].late === 6 && plan[a][iso(5)].n === 7 && plan[a][iso(5)].late === 7, 'the next days: what is still open by then is overdue, what repeats counts once: ' + JSON.stringify(plan[a][next]));
  ok(await until(() => { const p = store.get('push-plan'); return p && (JSON.parse(p.buf).people[a][today] || {}).n === 6; }, 25000), 'the server has it a little after a change');
  // At 8, where the phone is
  const put = (uid, p, m = {}) => store.set(`push/${uid}/x`, { buf: Buffer.from(JSON.stringify({ endpoint: p.sub.endpoint, keys: p.sub.keys, prefs: { task: true, comment: true, done: false, quiet: true, ...m }, zone: 'Asia/Kolkata' })), at: new Date() });
  put(a, ph); put('dev', dev, { day: false }); const utc = (day, h, m) => new Date(Date.parse(day + 'T00:00:00Z') + (h * 60 + m - 330) * 60000);
  await w.morning(env, utc(today, 7, 45)); ok(!ph.got.length, 'not before 8'); await w.morning(env, utc(today, 8, 0)); let n = ph.got[0] || {};
  ok(n.title === '6 tasks today · 4h 15m planned' && n.body === '1 of them overdue\nFirst\nLate\nOne\nTwo\nPart A\nDaily' && n.today === true, 'at 8: ' + JSON.stringify(n)); await w.morning(env, utc(today, 8, 15)); ok(ph.got.length === 1, 'only once'); ok(!dev.got.length, 'switched off: none');
  await w.morning(env, utc(next, 8, 0)); ok(ph.got.length === 2 && ph.got[1].title === '7 tasks today · 5h 15m planned', 'the next day, also when nobody opened TreeFlow'); await w.morning(env, utc(iso(20), 8, 0)); ok(ph.got.length === 2, 'no tasks: none');
  // A task that is finished isn't in it any more; closing the app sends the change at once
  await local(A, `const t = st.tasks.find(t => t.id === 'One'); t.completed = true; t.completedAt = Date.now();`); await wait(800); await A.evaluate(() => window.__tfTeam.sendPlan()); ok(await until(() => JSON.parse(store.get('push-plan').buf).people[a][today].n === 5), 'finished: out');
  put(a, ph); await w.morning(env, utc(today, 8, 0)); ok(/^5 tasks today · 3h 15m/.test((ph.got[2] || {}).title), 'and the next one says so');
  // Twenty tasks: twelve names and how many more
  await local(A, `for (let i = 0; i < 20; i++) st.tasks.push({ id: 'm' + i, title: 'More ' + i, parentId: null, completed: false, tagIds: [], createdAt: 50 + i, updatedAt: 1, order: 50 + i, assigneeUids: [a[0]], assigneeUid: a[0], dueDate: a[1] });`, [a, iso(2)]); await wait(800); await until(async () => { await A.evaluate(() => window.__tfTeam.sendPlan()); return (JSON.parse(store.get('push-plan').buf).people[a][iso(2)] || {}).n === 26; }, 20000);
  await w.morning(env, utc(iso(2), 8, 0)); n = ph.got[3] || {}; ok(/^26 tasks today/.test(n.title) && /\n\+ 14 more$/.test(n.body), 'many: ' + n.title + ' ' + String(n.body).slice(-9));
  // Only overdue tasks: a notification too
  const late = store.get('push-plan').buf, only = JSON.parse(late); only.people[a][today] = { n: 2, min: 30, late: 2, list: ['X', 'Y'] }; store.set('push-plan', { buf: Buffer.from(JSON.stringify(only)), at: new Date() }); put(a, ph); await w.morning(env, utc(today, 8, 0)); n = ph.got[4] || {}; ok(n.title === '2 tasks today · 30m planned' && n.body === 'All of them overdue\nX\nY', 'only overdue ones: ' + JSON.stringify(n)); store.set('push-plan', { buf: late, at: new Date() });
  // The push service is down at 8: a quarter of an hour later
  put(a, ph); down = true; await w.morning(env, utc(today, 8, 0)); down = false; const before = ph.got.length; for (const [k, x] of store) if (k.startsWith('push/' + a)) x.buf = Buffer.from(JSON.stringify({ ...JSON.parse(x.buf), prefs: { quiet: false } })); await w.morning(env, utc(today, 8, 15)); ok(ph.got.length === before + 1, 'tried again');
  // Only the team may send a plan, and only for its own people
  ok(await A.evaluate(() => fetch('/api/push/plan', { method: 'POST', body: '{}' }).then(r => r.status)) === 403, 'needs a sign-in'); await A.evaluate(() => window.__tfTeam.videoCall('POST', '/plan', { people: { stranger: { '2026-01-01': { n: 1 } } } }, '/api/push')); ok(!('stranger' in JSON.parse(store.get('push-plan').buf).people), 'only people of the team');
  // A tap: your own tasks on the Timeline
  await A.evaluate(() => navigator.serviceWorker.ready); const sw = ctx.serviceWorkers()[0]; await sw.evaluate((d) => { self.dispatchEvent(new PushEvent('push', { data: JSON.stringify(d) })); }, ph.got[0]); await until(() => sw.evaluate(async () => (await self.registration.getNotifications()).length));
  const at = () => A.evaluate(() => { const s = window.TreeFlowApp.getState(); return s.activeViewId + ' ' + (s.personFilter === window.__tfTeam.user.uid); });
  await sw.evaluate(async () => { const [n] = await self.registration.getNotifications(); self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n })); }); ok(await until(async () => await at() === 'view-timeline true'), 'a tap opens your tasks: ' + await at());
  await A.screenshot({ path: path.resolve(__dirname, '../../screenshots/t204-today.png') });
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.activeViewId = 'view-all'; s.personFilter = null; window.TreeFlowApp.render(); }); await A.goto(HOME + '&today=1'); ok(await until(async () => await at().catch(() => '') === 'view-timeline true', 15000), 'and when TreeFlow was closed'); ok(await until(() => !/today=/.test(A.url()), 5000), 'only once');
  await browser.close(); done(A, { errs: [] });
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
