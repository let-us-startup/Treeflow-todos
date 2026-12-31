// Team mode against the Firebase emulators (Auth + Firestore), two people in two browsers.
// Run through tests/team/run.sh, which starts the emulators and a local web server.
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const SDK_DIR = process.env.FIREBASE_SDK_DIR; // node_modules/firebase
const OWNER = 'owner@test.dev', DEV = 'dev@test.dev';
const URL = `http://localhost:8765/?emulator=1&owner=${OWNER}`;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 8000) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await wait(150); } return v; }

async function person(browser, name) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/13\.5\.0\/(firebase-[a-z]+\.js)$/, (route) => {
    const file = route.request().url().split('/').pop();
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK_DIR, file)) });
  });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/\/api\/(video|ask(\?.*)?|push|push\/plan)$/.test(m.location().url) && !/permission|PERMISSION|Write failed|net::ERR/.test(m.text())) p.errs.push(m.text()); });
  p.label = name; p.logs = [];
  p.on('console', m => p.logs.push(m.type() + ': ' + m.text().slice(0, 300)));
  return p;
}
const gateText = (p) => p.evaluate(() => document.body.classList.contains('team-gate') ? document.getElementById('team-gate-body').innerText : '');
const titles = (p) => p.evaluate(() => window.TreeFlowApp.getState().tasks.map(t => t.title).sort());
const local = (p, fn, arg) => p.evaluate(([src, a]) => { const st = window.TreeFlowApp.getState(); new Function('st', 'a', src)(st, a); window.__tfTeam.onLocalSave(); window.TreeFlowApp.render(); }, [fn, arg]);
// A direct Firestore call as this person, to check the rules (not just the app) say no.
const direct = (p, src) => p.evaluate(async (src) => { const T = window.__tfTeam, f = T.fb; try { await new Function('T', 'f', 'return (async () => {' + src + '})()')(T, f); return 'allowed'; } catch (e) { return e.code || e.message; } }, src);

(async () => {
  const browser = await chromium.launch();
  const A = await person(browser, 'owner');
  // The owner already has personal tasks on this device
  await A.goto('http://localhost:8765/?demo=1');
  await A.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('treeflow_state_v1'));
    const now = Date.now();
    s.tasks = [
      { id: 'p1', title: 'Launch app', parentId: null, completed: false, tagIds: [], createdAt: now - 5000, dueDate: '', estimateMin: 120 },
      { id: 'p2', title: 'Write copy', parentId: 'p1', completed: false, tagIds: [], createdAt: now - 4000, dueDate: '', estimateMin: 30 },
      { id: 'p3', title: 'Record video', parentId: 'p1', completed: true, tagIds: [], createdAt: now - 3000, dueDate: '' }
    ];
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });

  // 1. Sign-in gate
  await A.goto(URL);
  const g1 = await until(async () => { const t = await gateText(A); return /Sign in to TreeFlow/.test(t) && t; });
  ok(!!g1, 'gate asks to sign in');
  ok(await A.evaluate(() => getComputedStyle(document.querySelector('.app-shell')).visibility === 'hidden'), 'app hidden behind the gate');
  await A.screenshot({ path: path.resolve(__dirname, '../../screenshots/team-signin.png') });

  // 2. Owner signs in, team is created, migration prompt
  await A.evaluate((e) => window.__tfTestSignIn(e, 'Olivia Owner'), OWNER);
  const g2 = await until(async () => { const t = await gateText(A); return /Move your tasks/.test(t) && t; });
  ok(!!g2 && /3<\/b>|3 tasks/.test(g2 + ''), 'migration prompt offers 3 tasks: ' + JSON.stringify((g2 || '').slice(0, 80)));
  await A.screenshot({ path: path.resolve(__dirname, '../../screenshots/team-migrate.png') });
  await A.click('#team-gate-body .btn-primary');
  ok(await until(async () => !(await gateText(A))), 'app opens after moving');
  ok(JSON.stringify(await titles(A)) === JSON.stringify(['Launch app', 'Record video', 'Write copy']), 'owner sees migrated tasks');
  ok(await A.evaluate(() => !!document.getElementById('team-avatar')), 'avatar shows in header');

  // 3. Invite the developer through the Team screen
  await A.click('#btn-more'); await wait(150);
  await A.click('#team-menu-items [data-team="team"]'); await wait(200);
  await A.fill('#team-modal .team-add input', 'Dev@Test.dev');
  await A.click('#team-modal .team-add button');
  ok(await until(() => A.evaluate(() => /dev@test\.dev[\s\S]*Invited/.test(document.querySelector('#team-modal .tm-body').innerText))), 'invite listed as pending');
  await A.screenshot({ path: path.resolve(__dirname, '../../screenshots/team-members.png') });
  // Copy the site link to send to teammates
  await A.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const shown = await A.textContent('#team-modal .tm-link-url');
  await A.click('#team-modal .tm-copy-link'); await wait(250);
  const copied = await A.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  ok(copied && copied === A.url().replace(/index\.html.*$/, '').replace(/[?#].*$/, '') && copied.endsWith(shown), 'Copy link copies the site address: ' + copied);
  ok(/Copied/.test(await A.textContent('#team-modal .tm-copy-link')), 'button says Copied');
  await A.click('#team-modal .icon-btn[aria-label="Close"]');

  // 4. A stranger is turned away; the invited developer gets in
  const B = await person(browser, 'dev');
  await B.goto(URL);
  await until(async () => /Sign in/.test(await gateText(B)));
  await B.evaluate(() => window.__tfTestSignIn('stranger@test.dev', 'Stranger'));
  ok(await until(async () => /not on this team/.test(await gateText(B))), 'stranger sees "not on this team"');
  ok(/permission-denied/.test(await direct(B, "await f.getDocs(f.collection(T.teamRef, 'tasks'));")), 'rules: stranger cannot read tasks');
  await B.evaluate(() => window.__tfTeam.signOut());
  await until(async () => /Sign in/.test(await gateText(B)));
  await B.evaluate((e) => window.__tfTestSignIn(e, 'Dev Eloper'), DEV);
  ok(await until(async () => !(await gateText(B)) && (await titles(B)).length === 3), 'developer joins and sees the 3 tasks');
  ok(await until(() => A.evaluate(() => Object.values(window.__tfTeam.teamData.members).some(m => m.email === 'dev@test.dev' && m.role === 'member'))), 'owner sees the developer as a member');
  ok(await B.evaluate(() => document.getElementById('btn-open-delete-all').hidden && document.getElementById('btn-open-samples').hidden), 'owner-only menu items hidden for the developer');
  await B.click('#btn-more'); await wait(150);
  ok(!(await B.$('#team-menu-items [data-team="settings"]')), 'no Team settings item for the developer');
  await B.screenshot({ path: path.resolve(__dirname, '../../screenshots/team-member-menu.png') });
  await B.keyboard.press('Escape'); await B.mouse.click(5, 300); await wait(150);

  // 5. Live sync both ways
  await A.tap('#fab-add-task'); await wait(200);
  await A.fill('#task-title-input', 'Fix login bug');
  await A.tap('#btn-save-task'); await wait(200);
  await A.evaluate(() => { const m = document.getElementById('time-tag-modal') || document.querySelector('.modal-backdrop.open'); if (m) m.classList.remove('open'); });
  ok(await until(async () => (await titles(B)).includes('Fix login bug')), 'owner adds a task → developer sees it');
  const createdBy = await A.evaluate(() => window.__tfTeam.remoteTasks.get(window.TreeFlowApp.getState().tasks.find(t => t.title === 'Fix login bug').id).createdBy === window.__tfTeam.user.uid);
  ok(createdBy, 'task records who created it');
  await local(B, "st.tasks.find(t => t.id === 'p2').completed = true;");
  ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'p2').completed === true)), 'developer completes a task → owner sees it');
  await local(B, "st.tasks.push({ id: 'b1', title: 'Dev task', parentId: 'p1', completed: false, tagIds: [], createdAt: Date.now(), dueDate: '' });");
  ok(await until(async () => (await titles(A)).includes('Dev task')), 'developer adds a subtask → owner sees it');

  // 6. Deleting: developer can delete own, not the owner's
  await local(B, "st.tasks = st.tasks.filter(t => t.id !== 'p3');");
  await wait(400);
  ok((await titles(B)).includes('Record video'), 'app puts back an owner task the developer deleted');
  ok(/permission-denied/.test(await direct(B, "await f.deleteDoc(f.doc(T.teamRef, 'tasks', 'p3'));")), 'rules: developer cannot delete owner\'s task');
  await local(B, "st.tasks = st.tasks.filter(t => t.id !== 'b1');");
  ok(await until(async () => !(await titles(A)).includes('Dev task')), 'developer deletes own task → gone for owner too');

  // 7. Permissions from Team settings
  await A.click('#btn-more'); await wait(150);
  await A.click('#team-menu-items [data-team="settings"]'); await wait(200);
  await A.screenshot({ path: path.resolve(__dirname, '../../screenshots/team-settings.png') });
  await A.click('#team-settings-modal input[data-lock="hideDoneParents"]');
  await A.click('#team-settings-modal input[data-k="prefs.hideDoneParents"]');
  ok(await until(() => B.evaluate(() => window.__tfTeam.teamData.settings.perms.devReorderPrio === false)), 'only the owner sets priorities, from the start');
  ok(/permission-denied/.test(await direct(B, "await f.updateDoc(f.doc(T.teamRef, 'tasks', 'p1'), { prioRank: 1 });")), 'rules: priority change refused when turned off');
  ok(await direct(B, "await f.updateDoc(f.doc(T.teamRef, 'tasks', 'p1'), { notes: 'from dev' });") === 'allowed', 'rules: other edits still allowed');
  await local(B, "st.tasks.find(t => t.id === 'p1').prioRank = 3;");
  ok(await B.evaluate(() => (window.TreeFlowApp.getState().tasks.find(t => t.id === 'p1').prioRank ?? null) === null), 'app undoes the developer\'s priority change');
  ok(await until(() => B.evaluate(() => { const c = document.getElementById('chk-hide-done-parents'); return c.disabled && c.checked && window.TreeFlowApp.getState().hideDoneParents === true; })), 'locked preference applied and greyed out for developer');
  ok(await A.evaluate(() => !document.getElementById('chk-hide-done-parents').disabled), 'owner can still change it');
  ok(/permission-denied/.test(await direct(B, "await f.updateDoc(T.teamRef, { 'settings.perms.devDeleteAny': true });")), 'rules: developer cannot change settings');
  ok(/permission-denied/.test(await direct(B, "await f.updateDoc(T.teamRef, { invites: f.arrayUnion('x@y.z') });")), 'rules: developer cannot invite');
  await A.click('#team-settings-modal .icon-btn[aria-label="Close"]');

  // 8. Views: owner's team view reaches everyone; developer's view stays personal
  const openSave = async (p) => {
    await p.tap('#btn-toggle-drawer'); await wait(150);
    await p.tap('#btn-drawer-save-view'); await wait(200);
  };
  const saveView = async (p, name, scope) => {
    await openSave(p);
    await p.fill('#saveview-name', name);
    if (scope) await p.check(`#saveview-scope input[value="${scope}"]`);
    await p.click('#btn-saveview-confirm'); await wait(250);
  };
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devFilters': true })); // off unless the owner allows it (t248)
  await until(() => B.evaluate(() => !document.getElementById('btn-toggle-drawer').hidden));
  await openSave(A);
  ok(await A.evaluate(() => !document.getElementById('saveview-scope').hidden), 'owner gets the Team / Only me choice');
  await A.locator('#saveview-backdrop .modal').screenshot({ path: path.resolve(__dirname, '../../screenshots/team-saveview.png') });
  await A.click('#btn-saveview-cancel'); await wait(150);
  await saveView(A, 'Sprint board');
  await saveView(A, 'My notes view', 'personal');
  const viewNames = (p) => p.evaluate(() => window.TreeFlowApp.getState().views.filter(v => !v.builtin).map(v => v.name + ':' + v.scope).sort().join(','));
  ok(await until(async () => (await viewNames(B)) === 'Sprint board:team'), 'developer sees only the team view: ' + await viewNames(B));
  await openSave(B);
  ok(await B.evaluate(() => document.getElementById('saveview-scope').hidden), 'developer gets no scope choice');
  await B.click('#btn-saveview-cancel'); await wait(150);
  await saveView(B, 'Dev focus');
  ok(await until(async () => (await viewNames(B)) === 'Dev focus:personal,Sprint board:team'), 'developer has own view plus team view');
  await wait(600);
  ok((await viewNames(A)) === 'My notes view:personal,Sprint board:team', 'owner does not see the developer\'s view');
  ok(await B.evaluate(() => { const chip = [...document.querySelectorAll('.view-chip, [data-view-id]')].find(c => /Sprint board/.test(c.textContent)); return !!chip && !/👥|🔒/.test(chip.textContent); }), 'team view chip has no icon');
  ok(await B.evaluate(() => { const chip = [...document.querySelectorAll('.view-chip')].find(c => /Dev focus/.test(c.textContent)); return !!chip && /🔒/.test(chip.textContent); }), 'own private view shows 🔒');
  ok(/permission-denied/.test(await direct(B, "await f.setDoc(f.doc(T.teamRef, 'views', 'hack'), { name: 'x' });")), 'rules: developer cannot write team views');
  await B.screenshot({ path: path.resolve(__dirname, '../../screenshots/team-views.png') });

  // 9. A large change (450 tasks) goes through in batches within the rules' limits
  await local(A, "for (let i = 0; i < 450; i++) st.tasks.push({ id: 'bulk' + i, title: 'Bulk ' + i, parentId: null, completed: false, tagIds: [], createdAt: Date.now() + i, dueDate: '' });");
  ok(await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) >= 454, 20000), 'developer receives 450 new tasks');
  await local(A, "st.tasks = st.tasks.filter(t => !t.id.startsWith('bulk'));");
  ok(await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) === 4, 60000), 'bulk delete syncs ' + await B.evaluate(() => window.TreeFlowApp.getState().tasks.length) + '/' + await A.evaluate(() => window.TreeFlowApp.getState().tasks.length));

  // 10. Removing the developer locks them out
  await A.evaluate(() => { window.confirm = () => true; });
  await A.click('#btn-more'); await wait(150);
  await A.click('#team-menu-items [data-team="team"]'); await wait(200);
  await A.click('#team-modal .tm-remove');
  ok(await until(async () => /not on this team/.test(await gateText(B))), 'removed developer is shown the not-on-team screen ' + JSON.stringify(await gateText(B)) + JSON.stringify(await A.evaluate(() => Object.values(window.__tfTeam.teamData.members).map(m => m.email))));
  ok(/permission-denied/.test(await direct(B, "await f.getDocs(f.collection(T.teamRef, 'tasks'));")), 'rules: removed developer cannot read tasks');

  // 11. Reload keeps the owner signed in with the team's tasks
  await A.reload();
  ok(await until(async () => !(await gateText(A)) && (await titles(A)).includes('Fix login bug')), 'owner stays signed in after reload');

  A.errs = A.errs.filter(e => !/404/.test(e)); /* no server part here for Running cost */ ok(!A.errs.length && !B.errs.length, 'no page errors ' + JSON.stringify([A.errs, B.errs]));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
