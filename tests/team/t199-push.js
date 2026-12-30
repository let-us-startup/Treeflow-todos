// Notifications: the real worker/push.js with a made-up push service that opens what arrives like a phone does, and the real sw.js.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { ok, wait, until, local, gateText, uidOf, done, OWNER, DEV } = require('./helpers');
const PORT = 8769, PUSH = 8770, HOME = `http://localhost:${PORT}/?emulator=1&owner=${OWNER}`;
const { u64, phone: made, openIt } = require('./push-phone'), phone = (name) => made(name, PUSH);
(async () => {
  const phones = {}, heads = []; let gone = '', down = false;
  http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', () => { const n = q.url.slice(1); if (down) { r.writeHead(503); return r.end(); } if (n === gone) { r.writeHead(410); return r.end(); } heads.push(q.headers); phones[n].got.push(openIt(phones[n], Buffer.concat(bits))); r.writeHead(201); r.end(); }); }).listen(PUSH);
  const { w: real, env, store, listen } = await require('./video-server')(), w = { ...real, morning: (e) => { store.delete('push-plan'); return real.morning(e); } }; // (the one at 8: t204)
  env.PUSH_TEST = `http://localhost:${PUSH}/`; await listen(PORT);
  const browser = await chromium.launch({ channel: 'chromium' });
  const open = async (email, name) => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] }), ph = phones[name] = phone(name);
    await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.0\/(firebase-[a-z]+\.js)$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(process.env.FIREBASE_SDK_DIR, route.request().url().split('/').pop())) }));
    // No real push service here: the browser's sign-up is made up, everything after it is real
    await ctx.addInitScript((sub) => { try { localStorage.setItem('treeflow_team_seen', String(Date.now())); sessionStorage.setItem('treeflow_keep_place', '1'); } catch (_) {}
      const made = { endpoint: sub.endpoint, options: {}, toJSON: () => sub, unsubscribe: async () => { sessionStorage.removeItem('subbed'); return true; } };
      PushManager.prototype.getSubscription = async () => sessionStorage.getItem('subbed') ? made : null; PushManager.prototype.subscribe = async (o) => { window.__key = o.applicationServerKey.length; sessionStorage.setItem('subbed', '1'); return made; };
      const real = Object.getOwnPropertyDescriptor(Notification, 'permission'); Object.defineProperty(Notification, 'permission', { configurable: true, get: () => window.__perm || (sessionStorage.getItem('perm') || 'default') }); Notification.requestPermission = async () => { sessionStorage.setItem('perm', 'granted'); return 'granted'; };
    }, ph.sub);
    await ctx.grantPermissions(['notifications'], { origin: `http://localhost:${PORT}` });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.ph = ph;
    await p.goto(HOME); await until(async () => /Sign in/.test(await gateText(p)), 15000); await p.evaluate(([e, n]) => window.__tfTestSignIn(e, n), [email, name]);
    await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); return p;
  };
  const A = await open(OWNER, 'Olivia Owner'.replace(' ', '_')); await A.evaluate((e) => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { invites: window.__tfTeam.fb.arrayUnion(e) }), DEV);
  await A.evaluate(() => window.__tfTeam.user.displayName);
  const B = await open(DEV, 'Dev_Eloper'), a = await uidOf(A), b = await uidOf(B); await until(() => A.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 2));
  // The one question
  ok(await until(() => B.isVisible('#push-ask .push-yes'), 12000), 'asked once, a moment after opening'); ok(/Get notifications on this phone\?[\s\S]*a task for today[\s\S]*comments on a task you made or were given, or tags you like @Dev_Eloper or @all[\s\S]*even when TreeFlow is closed/.test(await B.innerText('#push-ask')), 'its words');
  await B.screenshot({ path: path.resolve(__dirname, '../../screenshots/push-ask.png') });
  await B.tap('#push-ask .push-yes'); ok(await until(async () => [...store.keys()].some(k => k.startsWith(`push/${b}/`))), 'Turn on: this phone is kept'); ok(await B.evaluate(() => window.__key) === 65, "signed up with the server's key");
  await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await wait(5000); ok(!(await B.isVisible('#push-ask')), 'never asked again');
  // Quiet hours follow the phone's zone: make it day there
  const h = new Date().getUTCHours(), at = (want) => { const d = ((want - h) % 24 + 24) % 24, o = d > 12 ? d - 24 : d; return o ? `Etc/GMT${o > 0 ? '-' : '+'}${Math.abs(o)}` : 'Etc/GMT'; };
  const zone = (z) => store.forEach((x, k) => { if (k.startsWith('push/' + b)) x.buf = Buffer.from(JSON.stringify({ ...JSON.parse(x.buf), zone: z })); }); zone(at(12));
  ok(!w.isNight(at(12)) && w.isNight(at(23)) && w.isNight(at(3)) && !w.isNight('Asia/Kolkata', new Date('2026-01-01T02:31:00Z')) && w.isNight('Asia/Kolkata', new Date('2026-01-01T02:29:00Z')) && w.isNight('Asia/Kolkata', new Date('2026-01-01T15:30:00Z')), '9 pm to 8 am, where the phone is');
  const got = B.ph.got, next = async (n) => { await until(() => got.length >= n, 9000); return got[n - 1] || {}; };
  // Given a task
  await local(A, `st.tasks.push({ id: 'inv', title: 'Check the invoice page', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, order: 1, assigneeUids: [a], assigneeUid: a, dueDate: new Date().toLocaleDateString('en-CA') });`, b);
  let n = await next(1); ok(n.title === 'New task from Olivia_Owner' && n.body === 'Check the invoice page' && n.task === 'inv', JSON.stringify(n)); ok(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(heads[0].authorization) && heads[0]['content-encoding'] === 'aes128gcm' && Number(heads[0].ttl) > 0, 'signed');
  const [, jwt, key] = heads[0].authorization.match(/t=(\S+), k=(\S+)/), raw = Buffer.from(key, 'base64url'), pub = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: u64(raw.subarray(1, 33)), y: u64(raw.subarray(33)) } }), [x, y, z] = jwt.split('.');
  ok(crypto.verify('sha256', Buffer.from(x + '.' + y), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(z, 'base64url')) && JSON.parse(Buffer.from(y, 'base64url')).aud === `http://localhost:${PUSH}`, 'the signature is right'); ok(!/@/.test(Buffer.from(y, 'base64url')), 'nobody\'s email in it');
  // Several at once make one; my own and an undone one make none
  await local(A, `['P', 'Q', 'R', 'S'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: 2 + i, updatedAt: 1, order: 2 + i, dueDate: new Date().toLocaleDateString('en-CA'), assigneeUids: [t === 'S' ? a[0] : a[1]], assigneeUid: t === 'S' ? a[0] : a[1] })); st.tasks.push({ id: 'U', title: 'U', parentId: null, completed: false, tagIds: [], createdAt: 9, updatedAt: 1, order: 9, dueDate: new Date().toLocaleDateString('en-CA'), assigneeUids: [a[1]], assigneeUid: a[1] });`, [a, b]);
  await wait(1000); await local(A, `const t = st.tasks.find(t => t.id === 'U'); t.assigneeUids = [a]; t.assigneeUid = a;`, a); n = await next(2); ok(n.title === '3 new tasks from Olivia_Owner' && n.body === 'P\nQ\nR', 'three at once: ' + JSON.stringify(n));
  // A comment, and its answer to someone without notifications
  await A.evaluate(() => window.__tfTeam.addComment({ value: 'Use the new logo here please', style: {} }, 'inv')); n = await next(3); ok(n.title === 'Olivia_Owner on “Check the invoice page”' && n.body === 'Use the new logo here please' && n.comments, JSON.stringify(n));
  await wait(6500); ok(got.length === 3, 'nothing else came');
  // Only for today; a comment only for who is assigned (above, without a tag) or tagged
  await local(A, `st.tasks.push({ id: 'free', title: 'free', parentId: null, completed: false, tagIds: [], createdAt: 39, updatedAt: 1, order: 39 });`); await until(() => A.evaluate(() => window.__tfTeam.remoteTasks.has('free')));
  await A.evaluate(() => window.__tfTeam.addComment({ value: 'For nobody, me@all.com', style: {} }, 'free')); await local(A, `const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
    [['later', day(1)], ['nodate', ''], ['moved', day(3)], ['past', day(-1)], ['main', day(3)]].forEach(([id, due], i) => st.tasks.push({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: 40 + i, updatedAt: 1, order: 40 + i, dueDate: due, assigneeUids: id === 'main' ? [] : [a], assigneeUid: id === 'main' ? null : a })); st.tasks.push({ id: 'part', title: 'part', parentId: 'main', completed: false, tagIds: [], createdAt: 50, updatedAt: 1, order: 50, assigneeUids: [a], assigneeUid: a });`, b);
  await wait(6500); ok(got.length === 3, 'none for tomorrow, yesterday, no date, or a comment without a tag where nobody is assigned');
  await local(A, `st.tasks.find(t => t.id === 'moved').dueDate = new Date().toLocaleDateString('en-CA');`); await wait(6500); n = got[3] || {}; ok(got.length === 4 && n.body === 'moved', 'moved to today: told then ' + JSON.stringify(n)); got.splice(3, 1);
  await local(A, `st.tasks.find(t => t.id === 'main').dueDate = new Date().toLocaleDateString('en-CA');`); await wait(6500); ok(got.length === 4 && got[3].body === 'part', 'a main task moved to today: whoever has a part of it'); got.splice(3);
  // Ten at once: one that names all. Nothing gets lost without internet, with the app closed, or when the push service is down
  const ten = (from, n) => local(A, `for (let i = a[1]; i < a[1] + a[2]; i++) st.tasks.push({ id: 'x' + i, title: 'Job ' + i, parentId: null, completed: false, tagIds: [], createdAt: 60 + i, updatedAt: 1, order: 60 + i, dueDate: new Date().toLocaleDateString('en-CA'), assigneeUids: [a[0]], assigneeUid: a[0] });`, [b, from, n]);
  await ten(1, 10); n = await next(4); ok(n.title === '10 new tasks from Olivia_Owner' && n.body.split('\n').length === 10 && /Job 10$/.test(n.body), 'all ten by name'); got.splice(3);
  await A.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => String(u) === '/api/push' ? Promise.reject(new TypeError('no internet')) : f(u, o); }); await ten(20, 1); await wait(6000); ok(got.length === 3 && await A.evaluate(() => window.__tfTeam.waiting().length === 1), 'no internet: it waits');
  await A.evaluate(() => { const w = JSON.parse(localStorage.treeflow_push_wait); w.list[0].at -= 70000; localStorage.treeflow_push_wait = JSON.stringify(w); }); await A.reload(); n = await next(4); ok(n.body === 'Job 20', 'sent after opening again'); ok(await until(() => A.evaluate(() => !window.__tfTeam.waiting().length)), 'only once'); got.splice(3);
  down = true; await ten(30, 1); ok(await until(() => [...store.keys()].some(k => k.startsWith('push-held/')), 9000), 'push service down: kept'); down = false; await w.morning(env); ok(got.length === 4 && got[3].body === 'Job 30' && ![...store.keys()].some(k => k.startsWith('push-held/')), 'the timer sends it'); got.splice(3);
  // The settings
  await B.evaluate(() => window.__tfTeam.openPush()); await wait(200); ok(await B.$$eval('#push-modal [data-push]', e => e.map(x => x.dataset.push + x.checked).join()) === 'ontrue,daytrue,tasktrue,commenttrue,statustrue,teamtrue,quiettrue', 'the seven switches'); await B.screenshot({ path: path.resolve(__dirname, '../../screenshots/push-settings.png') });
  await B.tap('#push-modal .push-test'); n = await next(4); ok(/work on this device/.test(n.body), 'a test to this phone'); await B.locator('#push-modal [data-push="comment"]').uncheck({ force: true }); await wait(500); await B.locator('#push-modal [data-push="team"]').uncheck({ force: true }); await wait(500); zone(at(12));
  await A.evaluate(() => window.__tfTeam.addComment({ value: '@all Not wanted', style: {} }, 'inv')); await wait(6500); ok(got.length === 4, 'comments off: none comes');
  await local(B, `st.tasks.push({ id: 'mine', title: 'Made by Dev', parentId: null, completed: false, tagIds: [], createdAt: 20, updatedAt: 1, order: 20, assigneeUids: [a], assigneeUid: a });`, a); await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.id === 'mine')));
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(), st = window.__tfTeam; const t = s.tasks.find(t => t.id === 'mine'); t.completed = true; t.completedAt = Date.now(); st.onLocalSave(); }); n = await next(5); ok(n.title === 'Olivia_Owner finished a task' && n.body === 'Made by Dev', 'finished: ' + JSON.stringify(n));
  // Night: kept, then in the morning
  zone(at(23)); const give = (i) => local(A, `st.tasks.push({ id: 'n' + a[0], title: 'Night ' + a[0], parentId: null, completed: false, tagIds: [], createdAt: 30, updatedAt: 1, order: 30, dueDate: new Date().toLocaleDateString('en-CA'), assigneeUids: [a[1]], assigneeUid: a[1] });`, [i, b]);
  await give(1); const held = () => [...store.keys()].filter(k => k.startsWith('push-held/')).length; ok(await until(() => held() === 1, 9000) && got.length === 5, 'at night it waits'); await w.morning(env); ok(held() === 1 && got.length === 5, 'still night: still waits');
  await local(A, `st.tasks.push({ id: 'n9', title: 'Night 9', parentId: null, completed: false, tagIds: [], createdAt: 31, updatedAt: 1, order: 31, dueDate: new Date().toLocaleDateString('en-CA'), assigneeUids: [a], assigneeUid: a });`, b); await until(() => held() === 2, 9000);
  zone(at(8)); await w.morning(env); ok(got.length === 6 && got[5].title === '2 new tasks' && got[5].body === 'Night 1\nNight 9' && !held(), 'comes in the morning, both by name'); await w.morning(env); ok(got.length === 6, 'once');
  // Nobody outside the team, no other addresses
  const call = (p, m, x, d) => p.evaluate(([m, x, d]) => window.__tfTeam.videoCall(m, x, d, '/api/push'), [m, x, d]);
  ok((await call(A, 'POST', '', { items: [{ to: ['stranger', a], kind: 'task', task: 'x', title: 'x' }] })).sent === 0, 'only the team, not yourself'); ok((await call(A, 'POST', '/device', { sub: { ...B.ph.sub, endpoint: 'https://example.com/x' } })).why === 'device', 'only real push services'); ok((await call(A, 'POST', '/test', { endpoint: B.ph.sub.endpoint })).why === 'device', "no test to somebody else's phone");
  ok((await A.evaluate(() => fetch('/api/push', { method: 'POST', body: '{}' }).then(r => r.status))) === 403, 'needs a sign-in');
  // The real service worker shows it, a tap opens the task
  await B.evaluate(() => { document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open')); return navigator.serviceWorker.ready; }); const sw = B.context().serviceWorkers()[0];
  await sw.evaluate(async (d) => { self.dispatchEvent(new PushEvent('push', { data: JSON.stringify(d) })); }, got[2]);
  const shown = await until(() => sw.evaluate(async () => (await self.registration.getNotifications()).map(x => x.title + ' | ' + x.body + ' | ' + x.data.task)[0])); ok(shown === 'Olivia_Owner on “Check the invoice page” | Use the new logo here please | inv', 'shown: ' + shown);
  await sw.evaluate(async () => { const [n] = await self.registration.getNotifications(); self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n })); });
  ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().focusedTaskId === 'inv' && document.querySelector('#comments-page.open .cp-task') && /invoice/.test(document.querySelector('#comments-page .cp-task').textContent))), 'a tap opens the task at its comments');
  await B.goto(HOME + '&open=P'); ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().focusedTaskId === 'P'), 15000), 'and when TreeFlow was closed'); ok(!/open=/.test(B.url()), 'only once');
  // A team update: its button mutes them and opens the settings; when TreeFlow was closed too
  const teamOn = () => { const k = [...store.keys()].find(k => k.startsWith(`push/${b}/`)); return JSON.parse(store.get(k).buf).prefs.team; };
  await B.evaluate(() => window.__tfTeam.pushOn({ ...window.__tfTeam.pushChoice(), team: true })); ok(teamOn() === true, 'team updates on'); await B.evaluate(() => navigator.serviceWorker.ready); const sw2 = B.context().serviceWorkers()[0];
  await sw2.evaluate(async () => { self.dispatchEvent(new PushEvent('push', { data: JSON.stringify({ title: 'Olivia finished their first task today', body: 'P', task: 'P', tag: 'team-x', team: true }) })); });
  const btn = await until(() => sw2.evaluate(async () => { const n = (await self.registration.getNotifications({ tag: 'team-x' }))[0]; return n && n.actions.map(x => x.title).join(); })); ok(btn === 'Mute team updates', 'its button: ' + btn);
  await sw2.evaluate(async () => { const [n] = await self.registration.getNotifications({ tag: 'team-x' }); self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n, action: 'mute' })); });
  ok(await until(() => teamOn() === false) && await until(() => B.isVisible('#push-modal .push-from')), 'Mute: off, and the settings open');
  await B.evaluate(() => window.__tfTeam.pushOn({ ...window.__tfTeam.pushChoice(), team: true })); await B.goto(HOME + '&alerts=mute&about=P'); ok(await until(() => teamOn() === false, 15000) && await until(() => B.isVisible('#push-modal .push-from .push-about')) && !/alerts=|about=/.test(B.url()), 'and when TreeFlow was closed'); await B.evaluate(() => window.__tfTeam.closeBoxes());
  // Off; a phone that is gone is forgotten
  await B.evaluate(() => window.__tfTeam.openPush()); await wait(200); await B.locator('#push-modal [data-push="on"]').uncheck({ force: true }); ok(await until(() => ![...store.keys()].some(k => k.startsWith(`push/${b}/`))), 'off: forgotten'); ok(await B.$$eval('#push-modal [data-push]', e => e.length) === 1, 'just the one switch then');
  await B.locator('#push-modal [data-push="on"]').check({ force: true }); await until(() => [...store.keys()].some(k => k.startsWith(`push/${b}/`))); zone(at(12)); gone = 'Dev_Eloper'; await give(2); ok(await until(() => ![...store.keys()].some(k => k.startsWith(`push/${b}/`)), 9000), 'a phone that no longer exists is dropped');
  await B.evaluate(() => { window.__perm = 'denied'; window.__tfTeam.openPush(); }); ok(/blocked/.test(await B.innerText('#push-modal .tm-body')), 'blocked: says where to change it');
  await browser.close(); done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
