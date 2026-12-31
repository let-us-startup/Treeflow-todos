// A new task with a recording or files: nobody else meets it until everything is uploaded. Then it is there by itself, with its notification,
// also when TreeFlow is closed on the phone it comes from. Whoever made it sees that, is reminded, and can share it at once.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { own, ok, wait, until, local, gateText, uidOf, done, OWNER, DEV } = require('./helpers'), { phone, openIt } = require('./push-phone');
const PORT = 8791, PUSH = 8792, HOME = `http://localhost:${PORT}/?emulator=1&owner=${OWNER}`, MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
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
    await local(A, `const t = st.tasks.find(t => t.id === a.id); t.dueDate = new Date().toLocaleDateString('en-CA'); t.assigneeUids = [a.b]; t.assigneeUid = a.b; t.updatedAt = Date.now();`, { id, b }); return id;
  };
  const has = (p, id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.some(t => t.id === id), id), field = (id) => A.evaluate((id) => (window.TreeFlowApp.getState().tasks.find(t => t.id === id) || {}).uploading || null, id);
  const go = async (id) => { await A.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(300); }, bar = async () => (await A.locator('.uploading-bar').count()) ? (await A.innerText('.uploading-bar')).replace(/\s+/g, ' ') : '';
  const shot = (p, n) => p.screenshot({ path: path.resolve(__dirname, `../../screenshots/${n}.png`) }), records = () => [...store.keys()].filter(k => k.startsWith('push-hidden/'));
  const log = () => A.evaluate(async () => { const T = window.__tfTeam, s = await T.fb.getDocs(T.fb.collection(T.teamRef, 'activity')); return s.docs.map(d => d.data().title + ' ' + d.data().text).join('|'); });
  // ---- a recording on its way
  const one = await create('Look at this', 'Screen recording', own(MP4)); ok(await field(one), 'marked as on its way');
  await local(A, `st.tasks.push({ id: 'kid', title: 'Secret kid', parentId: a, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: 1, order: 1 });`, one);
  await until(() => waits().length === 1 && records().length === 1, 15000); await wait(1500);
  ok(!(await has(B, one)) && !(await has(B, 'kid')) && await B.evaluate(() => window.__tfTeam.veiled.size === 2 && !/Look at this|Secret kid/.test(document.body.innerText)), 'the other one sees nothing of it, nor of its subtask');
  await local(A, `const t = st.tasks.find(t => t.id === a); t.title = 'Look at that'; t.updatedAt = Date.now();`, one); await A.evaluate((id) => window.__tfTeam.addComment({ value: 'psst', style: {} }, id), one); await wait(1500); ok(!/Look at|psst/.test(await log()), 'nothing in the activity: ' + await log());
  await B.evaluate(() => { window.__tfTeam.planDue = true; return window.__tfTeam.sendPlan(); }); let plan = JSON.parse(store.get('push-plan').buf); ok(one in plan.tasks && !/Look at/.test(JSON.stringify(plan)), "the other one's plan for the server knows only that it exists"); await A.evaluate(() => { window.__tfTeam.planDue = true; return window.__tfTeam.sendPlan(); }); plan = JSON.parse(store.get('push-plan').buf); ok(!/Look at/.test(JSON.stringify(plan.people[b])), 'not in their morning notification');
  await B.evaluate((id) => window.__tfTeam.openFrom(id, false, 0), one); ok(/isn't shared yet/.test(await B.innerText('#toast')), 'its link: ' + await B.innerText('#toast'));
  await A.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; }); await go(null); ok(/🔒 Only you/.test(await A.evaluate(() => document.body.innerText)), 'the row says so to me'); await shot(A, 't255-row'); await go(one); ok(/Only you see this task Your team sees it when everything is uploaded\. Share now/.test(await bar()), await bar()); await shot(A, 't255-card');
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits the phone');
  // ---- stuck: only I hear it, twice at most
  await tick(9); ok(!mine.length, 'no reminder after 9 minutes'); await tick(11); await tick(12); ok(!dev.length && mine.length === 1 && mine[0].title === 'Your team can\'t see “Look at that” yet' && /^Recording still uploading\. Keep TreeFlow open/.test(mine[0].body), 'after 10 minutes I hear it, the other one doesn\'t: ' + JSON.stringify(mine)); await tick(1500); await tick(3000); ok(mine.length === 2 && !dev.length, 'once more a day later, then no more');
  // ---- uploaded: there by itself
  stuck = false; ok(await until(() => has(B, one), 45000) && await has(B, 'kid'), 'uploaded: it is there by itself, with its subtask'); ok(await B.evaluate((id) => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === id); return t.video && !t.video.up && !t.uploading; }, one), 'with the recording'); ok(await until(() => dev.length === 1, 9000) && dev[0].task === one && dev[0].body === 'Look at that', 'and its notification ' + JSON.stringify(dev)); await tick(20); ok(dev.length === 1 && !waits().length && !records().length, 'once'); ok(!(await bar()), 'the note is gone');
  // ---- a file added later doesn't hide it
  stuck = true; await go(one); const c = A.waitForEvent('filechooser'); await A.locator('.focused-root-chips [data-quick="attach"]').tap(); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: /File|Photo/ }).first().tap(); await (await c).setFiles({ name: 'later.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 later') }); ok(await until(() => B.evaluate((id) => ((window.TreeFlowApp.getState().tasks.find(t => t.id === id) || {}).files || []).length === 1, one)) && !(await field(one)), 'a file added later: the others keep seeing the task');
  // ---- share now
  const two = await create('Urgent one', /File|Photo/, { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 big') }); await until(() => waits().length === 1, 15000); ok(!(await has(B, two)), 'a file too'); await go(two); await A.tap('.uploading-bar .btn'); ok(await until(() => has(B, two)) && await until(() => dev.length === 2, 9000) && /Urgent one\nFile still uploading/.test(dev[1].body), 'Share now: seen and told at once ' + JSON.stringify(dev[1])); ok(/The rest follows/.test(await toast()), await toast());
  // ---- the phone finished it with TreeFlow closed: whoever looks first shares it
  const three = await create('From a closed app', /File|Photo/, { name: 'closed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 closed') }); await until(() => waits().length === 1, 15000); const fid = await A.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id).files[0].id, three); const errs = A.errs, actx = A.context(); await A.close();
  await wait(500); ok(!(await has(B, three)), 'still hidden'); store.set('main/file-' + fid, { buf: Buffer.from('x'), at: new Date(), customMetadata: { by: a } }); ok(await until(() => has(B, three), 45000), 'found by itself'); await tick(); ok(dev.length === 3 && dev[2].body === 'From a closed app', 'told by the server: ' + JSON.stringify(dev[2]));
  // ---- made with two files, and only one is on it yet: it isn't complete
  await B.evaluate(async ([a, fid]) => { const T = window.__tfTeam, f = T.fb; T.veiled.set('half', { c: '', t: { id: 'half', title: 'Half', createdBy: a, uploading: { dev: 'x', at: 1, n: 2 }, files: [{ id: fid, name: 'a', type: '', up: 'phone' }] } }); window.__tx = 0; const real = T.fb; T.fb = { ...real, runTransaction: (...x) => { window.__tx++; return real.runTransaction(...x); } }; await T.veilAsk(); T.fb = real; T.veiled.delete('half'); }, [a, fid]); ok(await B.evaluate(() => window.__tx === 0), 'one of two files there: still hidden');
  // ---- opened again; something that can't be uploaded: it waits for me
  const A2 = await actx.newPage(); A2.errs = errs; A2.on('pageerror', e => errs.push(e.message)); await A2.goto(HOME); await until(() => A2.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000);
  await A2.evaluate((b) => { const s = window.TreeFlowApp.getState(); s.tasks.push({ id: 'lost', title: 'Lost one', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: 1, order: 9, assigneeUids: [b], assigneeUid: b, dueDate: new Date().toLocaleDateString('en-CA'), uploading: { dev: localStorage.treeflow_dev, at: Date.now(), lost: true } }); window.__tfTeam.onLocalSave(); s.focusedTaskId = 'lost'; window.TreeFlowApp.render(); }, b); await wait(5000);
  ok(!(await has(B, 'lost')) && dev.length === 3 && /couldn't be uploaded.*Share without it/s.test(await A2.innerText('.uploading-bar')), 'lost: not shared by itself'); await shot(A2, 't255-lost'); await A2.tap('.uploading-bar .btn'); ok(await until(() => has(B, 'lost')) && await until(() => dev.length === 4, 12000), 'shared without it');
  // ---- without files: at once, as before
  await A2.evaluate((b) => { const s = window.TreeFlowApp.getState(); s.tasks.push({ id: 'plain', title: 'Plain', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), updatedAt: 1, order: 9 }); window.__tfTeam.onLocalSave(); }, b); ok(await seen('plain'), 'without files: at once');
  await browser.close(); done(A2, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
