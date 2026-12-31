// A task that the others see already gets a recording or file and is given to someone for today: its notification waits for the upload,
// 10 minutes at most. Then it says so, and whoever is uploading hears it too. The real worker/push.js, video.js and files.js.
// (A new task isn't seen by the others until its upload is done: t255)
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { own, ok, wait, until, local, gateText, uidOf, done, OWNER, DEV } = require('./helpers'), { phone, openIt } = require('./push-phone');
const PORT = 8787, PUSH = 8788, HOME = `http://localhost:${PORT}/?emulator=1&owner=${OWNER}`, MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const all = { mine: phone('mine', PUSH), dev: phone('dev', PUSH) }, dev = all.dev.got, mine = all.mine.got;
  http.createServer((q, r) => { const bits = []; q.on('data', d => bits.push(d)); q.on('end', () => { const p = all[q.url.slice(1)]; p.got.push(openIt(p, Buffer.concat(bits))); r.writeHead(201); r.end(); }); }).listen(PUSH);
  const { w, env, store, listen } = await require('./video-server')(); env.PUSH_TEST = `http://localhost:${PUSH}/`; await listen(PORT);
  const browser = await chromium.launch({ channel: 'chromium' }); let stuck = true;
  const open = async (email, name) => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.0\/(firebase-[a-z]+\.js)$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(process.env.FIREBASE_SDK_DIR, route.request().url().split('/').pop())) }));
    await ctx.route(/\/api\/(video\/\w+\/part\/|file\/\w+$)/, (route) => (stuck && route.request().method() === 'PUT' ? route.abort() : route.continue())); // the upload doesn't get through
    await ctx.addInitScript(() => { try { localStorage.setItem('treeflow_team_seen', String(Date.now())); localStorage.setItem('treeflow_push_asked', '1'); sessionStorage.setItem('treeflow_keep_place', '1'); } catch (_) {} });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(HOME); await until(async () => /Sign in/.test(await gateText(p)), 15000);
    await p.evaluate(([e, n]) => window.__tfTestSignIn(e, n), [email, name]); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); return p;
  };
  const A = await open(OWNER, 'Olivia Owner'); await A.evaluate((e) => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { invites: window.__tfTeam.fb.arrayUnion(e) }), DEV); const B = await open(DEV, 'Dev Eloper'), a = await uidOf(A), b = await uidOf(B);
  await until(() => A.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 2));
  const kept = (u, p, zone, quiet) => store.set(`push/${u}/x`, { buf: Buffer.from(JSON.stringify({ endpoint: p.sub.endpoint, keys: p.sub.keys, prefs: { day: false, task: true, comment: true, status: false, team: false, quiet }, zone })), at: new Date() }); kept(a, all.mine, 'Asia/Kolkata', false); kept(b, all.dev, 'Asia/Kolkata', false);
  const waits = () => [...store.keys()].filter(k => k.startsWith('push-wait/')), tick = (min = 0) => w.arrived(env, new Date(Date.now() + min * 60000)), toast = () => A.innerText('#toast');
  const seen = (id) => until(() => B.evaluate((id) => window.TreeFlowApp.getState().tasks.some(t => t.id === id), id));
  const add = (id, more = '') => local(A, `st.tasks.push({ id: a.id, title: 'Task ' + a.id, parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: 1, order: Date.now(), dueDate: new Date().toLocaleDateString('en-CA'), assigneeUids: [a.b], assigneeUid: a.b }); ${more}`, { id, b });
  // The real way: the Add Task box, with a recording
  const create = async (title, what, file) => {
    await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); document.querySelector('.fab-add').click(); }); await wait(350); await A.fill('#task-title-input', title);
    await until(() => A.locator('#sheet-attach-chip').count()); const c = A.waitForEvent('filechooser'); await A.tap('#sheet-attach-chip'); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: what }).first().tap(); await (await c).setFiles(file);
    await wait(1500); await A.tap('#btn-save-task'); const id = await until(() => A.evaluate((t) => (window.TreeFlowApp.getState().tasks.find(x => x.title === t) || {}).id, title));
    await local(A, `const t = st.tasks.find(t => t.id === a.id); t.dueDate = new Date().toLocaleDateString('en-CA'); t.assigneeUids = [a.b]; t.assigneeUid = a.b; delete t.uploading; t.updatedAt = Date.now(); window.__tfTeam.shareHeld(a.id);`, { id, b }); return id;
  };
  const one = await create('Look at this', 'Screen recording', own(MP4));
  ok(await seen(one) && await until(() => B.evaluate((id) => (window.TreeFlowApp.getState().tasks.find(t => t.id === id).video || {}).up, one)), 'the task is there at once, with its recording on the way');
  ok(await until(() => waits().length === 1, 12000) && !dev.length, 'the notification waits on the server'); ok(await until(async () => /Dev will get a notification when the upload is done/.test(await toast())), await toast());
  await tick(); await tick(9); ok(!dev.length && waits().length === 1, 'still waiting after 9 minutes');
  stuck = false; const vid = await A.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id).video.id, one); ok(await until(() => store.has('main/' + vid), 40000), 'the upload goes on by itself'); await tick();
  ok(dev.length === 1 && dev[0].title === 'New task from Olivia' && !/uploading/.test(dev[0].body) && dev[0].task === one && !mine.length && !waits().length, 'uploaded: it goes out ' + JSON.stringify(dev)); await tick(20); ok(dev.length === 1, 'once');
  // It never arrives: after 10 minutes, with a word about it
  stuck = true; const two = await create('Stuck one', 'Screen recording', own(MP4)); await until(() => waits().length === 1, 12000); await tick(11);
  ok(dev.length === 2 && /Recording still uploading$/.test(dev[1].body) && dev[1].task === two && !('late' in dev[1]), 'after 10 minutes anyway: ' + JSON.stringify(dev[1])); ok(mine.length === 1 && mine[0].title === 'Recording not uploaded yet' && /^Stuck one\nKeep TreeFlow open on the phone or computer you added it from\.$/.test(mine[0].body) && mine[0].task === two, 'and I hear it: ' + JSON.stringify(mine)); await tick(30); ok(dev.length === 2 && mine.length === 1, 'both once');
  // At night it is kept, without words that aren't true in the morning
  const h = new Date().getUTCHours(), at = (want) => { const d = ((want - h) % 24 + 24) % 24, o = d > 12 ? d - 24 : d; return o ? `Etc/GMT${o > 0 ? '-' : '+'}${Math.abs(o)}` : 'Etc/GMT'; };
  const up = `const t = st.tasks.find(t => t.id === a.id); t.files = [{ id: a.id.padStart(32, '0'), name: 'x.pdf', type: 'application/pdf', size: 9, by: window.__tfTeam.user.uid, at: 1, up: 'phone' }];`; // (a file that is on its way from another phone of mine)
  kept(b, all.dev, at(23), true); await add('a1', up); await until(() => waits().length === 1, 12000); await tick(11); const held = [...store.keys()].filter(k => k.startsWith('push-held/')); ok(dev.length === 2 && held.length === 1 && !/uploading/.test(store.get(held[0]).buf), 'at night: kept for the morning'); store.delete(held[0]); kept(b, all.dev, 'Asia/Kolkata', false);
  ok(mine.length === 2 && mine[1].title === 'File not uploaded yet', 'a file: ' + JSON.stringify(mine[1]));
  // A file arrives; a subtask waits for what is on its main task, and they go together
  await add('b2', up + ` st.tasks.push({ id: 'kid', title: 'Kid', parentId: 'b2', completed: false, tagIds: [], createdAt: Date.now(), updatedAt: 1, order: 1, assigneeUids: [a.b], assigneeUid: a.b });`); await until(() => waits().length === 1, 12000); await wait(500); ok(waits().length === 1, 'one for both');
  store.set('main/file-' + 'b2'.padStart(32, '0'), { buf: Buffer.from('x'), at: new Date() }); await tick(); ok(dev.length === 3 && dev[2].title === '2 new tasks from Olivia' && dev[2].body === 'Task b2\nKid', 'the file is there: ' + JSON.stringify(dev[2]));
  // Removed before it arrived: nothing to wait for
  await add('c3', up); await until(() => waits().length === 1, 12000); const id = 'c3'.padStart(32, '0'); await A.evaluate((id) => window.__tfTeam.videoCall('DELETE', '/' + id, null, '/api/file'), id); await tick(); ok(dev.length === 4 && dev[3].body === 'Task c3', 'the file was removed: it goes out ' + JSON.stringify(dev[3]));
  // Done or deleted meanwhile: none
  await add('d4', up); await until(() => waits().length === 1, 12000); await wait(50); await local(A, `const t = st.tasks.find(t => t.id === 'd4'); t.completed = true; t.completedAt = Date.now();`); await A.evaluate(() => { window.__tfTeam.planDue = true; return window.__tfTeam.sendPlan(); }); await tick(11); ok(dev.length === 4 && mine.length === 2 && !waits().length, 'finished meanwhile: nobody hears anything');
  // Without an upload: at once, as before
  await add('e5'); ok(await until(() => dev.length === 5, 9000) && dev[4].body === 'Task e5' && !waits().length, 'nothing to upload: right away');
  ok((await A.evaluate((b) => window.__tfTeam.videoCall('POST', '', { items: [{ to: [b], kind: 'task', task: 'z', title: 'z', wait: ['../x', 5, null] }] }, '/api/push'), b)).told[b] === 1 && !waits().length, 'nonsense to wait for is ignored');
  await browser.close(); done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
