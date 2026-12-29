// "Notify me when it's back" on a hidden task: only for who hid it, sent once by the real worker/push.js at that minute, not when it is unhidden or done.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { ok, wait, until, local, gateText, uidOf, done, OWNER, DEV } = require('./helpers'), { phone, openIt } = require('./push-phone');
const PORT = 8785, PUSH = 8786, HOME = `http://localhost:${PORT}/?emulator=1&owner=${OWNER}`;
(async () => {
  const all = { mine: phone('mine', PUSH), dev: phone('dev', PUSH) };
  http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', () => { const p = all[q.url.slice(1)]; p.got.push(openIt(p, Buffer.concat(bits))); r.writeHead(201); r.end(); }); }).listen(PUSH);
  const { w, env, store, listen } = await require('./video-server')(); env.PUSH_TEST = `http://localhost:${PUSH}/`; await listen(PORT);
  const browser = await chromium.launch({ channel: 'chromium' });
  const open = async (email, name) => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
    await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.0\/(firebase-[a-z]+\.js)$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(process.env.FIREBASE_SDK_DIR, route.request().url().split('/').pop())) }));
    await ctx.addInitScript(() => { try { localStorage.setItem('treeflow_team_seen', String(Date.now())); localStorage.setItem('treeflow_push_asked', '1'); sessionStorage.setItem('treeflow_keep_place', '1'); } catch (_) {} Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'denied' }); });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(HOME); await until(async () => /Sign in/.test(await gateText(p)), 15000);
    await p.evaluate(([e, n]) => window.__tfTestSignIn(e, n), [email, name]); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); return p;
  };
  const A = await open(OWNER, 'Olivia Owner'); await A.evaluate((e) => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { invites: window.__tfTeam.fb.arrayUnion(e) }), DEV); const B = await open(DEV, 'Dev Eloper'), a = await uidOf(A), b = await uidOf(B);
  await until(() => A.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 2));
  await local(A, `const n = Date.now(), d = new Date().toLocaleDateString('en-CA'); ['r', 's', 'q', 'v'].forEach((id, i) => st.tasks.push({ id, title: 'Task ' + id, parentId: null, completed: false, tagIds: [], createdAt: n + i, updatedAt: n, order: i, dueDate: d, startDate: '', assigneeUid: null, assigneeUids: [a.ub, a.ua] }));`, { ua: a, ub: b });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 4));
  const go = async (p) => { await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; document.getElementById('mode-execute').click(); s.groupByPrimary = 'timeline'; s.groupBySecondary = 'none'; s.collapsedGroupKeys = {}; window.TreeFlowApp.render(); }); await wait(300); }; await go(A); await go(B);
  const zone = await B.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  for (const [u, p] of [[a, all.mine], [b, all.dev]]) store.set(`push/${u}/x`, { buf: Buffer.from(JSON.stringify({ endpoint: p.sub.endpoint, keys: p.sub.keys, prefs: { day: false, task: true, comment: true, quiet: true }, zone })), at: new Date() });
  const wake = () => { const p = store.get('push-remind/' + b); return (p && JSON.parse(p.buf).wake) || {}; }, row = (id) => B.locator(`#task-output .group-section .task-row[data-task-id="${id}"]`).first();
  const box = async (id) => { await row(id).locator('.task-checkbox').click(); await wait(300); await B.click('#pick-snooze'); await wait(300); }, shot = (n) => B.screenshot({ path: path.resolve(__dirname, `../../screenshots/${n}.png`), scale: 'css' });
  const at = (id) => B.evaluate((id) => window.TreeFlowApp.getState().snoozed[id], id), ring = async (ms) => { const was = all.dev.got.length; await w.remind(env, new Date(ms)); return all.dev.got.slice(was); };
  // Off at first: nothing is sent
  await box('s'); ok(!(await B.isChecked('#hide-tell')) && !(await B.locator('.rem-off').count()), 'the switch is off at first'); await shot('t225-box'); await B.click('#pick-backdrop .pick-item:has-text("1 hour")'); await wait(2500); ok(!wake().s, 'without it: nothing on the server');
  // On, with a time of your own
  await box('r'); await B.click('.hide-tell'); ok(await B.isChecked('#hide-tell') && /blocked/.test(await B.innerText('.rem-off')), 'says that notifications are blocked on this device');
  await B.click('#hide-own-btn'); await B.selectOption('#hide-own-h', '2'); await B.selectOption('#hide-own-m', '30'); await shot('t225-own'); const m = await B.locator('#pick-backdrop .modal').boundingBox(); const g = await B.locator('#hide-own-go').boundingBox(); ok(m.y >= 0 && g.y + g.height <= m.y + m.height && await B.evaluate(() => { const x = document.querySelector('#pick-backdrop .modal'); return x.scrollHeight <= x.clientHeight; }), 'all of it is on the screen, without scrolling'); await B.click('#hide-own-go');
  ok(/then you get a notification/.test(await B.innerText('#toast')), await B.innerText('#toast')); ok(await until(() => wake().r, 8000), 'the server has it soon'); const t = await at('r'); ok(wake().r.at === t && wake().r.title === 'Task r' && !wake().s, JSON.stringify(wake()));
  await B.click('.snooze-line'); await wait(300); ok(/🔔/.test(await row('r').innerText()) && !/🔔/.test(await row('s').innerText()), 'the bell stands on that task only'); await shot('t225-shown');
  ok(!(await ring(t - 60000)).length, 'not before'); let n = await ring(t + 20000); ok(n.length === 1 && n[0].title === 'Back in your list: Task r' && n[0].body === 'Due today' && n[0].task === 'r', JSON.stringify(n)); ok(!(await ring(t + 80000)).length, 'once'); ok(!all.mine.got.length, 'nobody else gets it');
  store.delete('push-reminded/' + b); ok((await ring(t + 10 * 60000)).length === 1, 'the timer was late: it still comes'); store.delete('push-reminded/' + b); ok(!(await ring(t + 20 * 60000)).length, 'too late: no more');
  // Unhidden: no notification. The choice is remembered
  await row('r').locator('[data-unsnooze]').click(); ok(await until(() => !wake().r, 8000), 'unhidden: gone from the server'); await box('q'); ok(await B.isChecked('#hide-tell'), 'the switch stays as you left it'); await B.click('#pick-backdrop .pick-item:has-text("3 hours")'); ok(await until(() => wake().q, 8000), 'also with a ready time'); const tq = await at('q');
  // An app from before sends no hidden ones: they stay
  await B.evaluate(() => window.__tfTeam.videoCall('POST', '/plan', { people: {}, mine: { zone: 'Asia/Kolkata', list: {} } }, '/api/push')); ok(wake().q, 'an older app leaves them');
  // Undo, and done by someone else meanwhile
  await box('v'); await B.click('#pick-backdrop .pick-item:has-text("5 hours")'); await until(() => wake().v, 8000); await B.click('#toast button'); ok(await until(() => !wake().v, 8000), 'Undo: gone too');
  await local(A, `st.tasks.find(t => t.id === 'q').completed = true;`); await wait(900); await A.evaluate(() => { window.__tfTeam.planDue = true; return window.__tfTeam.sendPlan(); }); ok(!(await ring(tq + 20000)).length, 'done meanwhile: silent');
  // Kept after a reload
  await box('r'); await B.click('#pick-backdrop .pick-item:has-text("8 hours")'); await until(() => wake().r, 8000); await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.wakesLive), 15000); await wait(1500); ok(wake().r && await B.evaluate(() => { const s = window.TreeFlowApp.getState(); return s.snoozeBell.r === s.snoozed.r; }), 'kept after a reload');
  await browser.close(); done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
