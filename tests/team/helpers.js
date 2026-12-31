// Shared helpers for the team-mode emulator tests (run through run.sh).
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const SDK_DIR = process.env.FIREBASE_SDK_DIR;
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
  // As if this person used the app a moment ago, so it keeps their place (t135 tests the team's starting screen)
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('treeflow_team_seen')) localStorage.setItem('treeflow_team_seen', String(Date.now())); if (!localStorage.getItem('test_by_hand')) sessionStorage.setItem('treeflow_keep_place', '1'); } catch (_) {} });
  const p = await ctx.newPage();
  p.errs = []; p.label = name;
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/\/api\/(video|ask(\?.*)?|push|push\/(plan|held|share)|video\/\w+\/steps|file\/\w+\/link)$/.test(m.location().url) /* no server part here */ && !/permission|PERMISSION|Write failed|net::ERR/.test(m.text())) p.errs.push(m.text()); });
  return p;
}
const gateText = (p) => p.evaluate(() => document.body.classList.contains('team-gate') ? document.getElementById('team-gate-body').innerText : '');
const titles = (p) => p.evaluate(() => window.TreeFlowApp.getState().tasks.map(t => t.title).sort());
// Change the app's state like a tap would, then let it save (and sync).
const local = (p, src, arg) => p.evaluate(([src, a]) => { const st = window.TreeFlowApp.getState(); new Function('st', 'a', src)(st, a); window.__tfTeam.onLocalSave(); window.TreeFlowApp.render(); }, [src, arg]);
// A direct Firestore call as this person, to check what the rules allow.
const direct = (p, src) => p.evaluate(async (src) => { const T = window.__tfTeam, f = T.fb; try { await new Function('T', 'f', 'return (async () => {' + src + '})()')(T, f); return 'allowed'; } catch (e) { return e.code || e.message; } }, src);
const uidOf = (p) => p.evaluate(() => window.__tfTeam.user.uid);
const shot = (p, name) => p.screenshot({ path: path.resolve(__dirname, '../../screenshots/' + name + '.png') });

// Owner A and developer B, both signed in to an empty team.
async function twoPeople(browser) {
  const A = await person(browser, 'owner');
  await A.goto(URL);
  await until(async () => /Sign in/.test(await gateText(A)));
  await A.evaluate((e) => window.__tfTestSignIn(e, 'Olivia Owner'), OWNER);
  await until(async () => !(await gateText(A)) && await A.evaluate(() => window.__tfTeam && window.__tfTeam.ready));
  await A.evaluate((e) => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { invites: window.__tfTeam.fb.arrayUnion(e) }), DEV);
  const B = await person(browser, 'dev');
  await B.goto(URL);
  await until(async () => /Sign in/.test(await gateText(B)));
  await B.evaluate((e) => window.__tfTestSignIn(e, 'Dev Eloper'), DEV);
  await until(async () => !(await gateText(B)) && await B.evaluate(() => window.__tfTeam && window.__tfTeam.ready));
  await until(() => A.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 2));
  return { A, B };
}
// Lets members filter and save views (off unless the owner allows it: t248)
async function lettingFilter(A, B) {
  await A.evaluate(() => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { 'settings.perms.devFilters': true }));
  await until(() => B.evaluate(() => !document.getElementById('btn-toggle-drawer').hidden));
}
function done(A, B) {
  ok(!A.errs.length && !B.errs.length, 'no page errors ' + JSON.stringify([A.errs, B.errs]));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
}
// A recording of its own for each task (the same file twice would show the "already in" note, and its AI waits): a few bytes in an empty box at the end
let clips = 0;
const own = (f) => { const b = Buffer.alloc(16); b.writeUInt32BE(16, 0); b.write('free', 4); b.writeUInt32BE(++clips, 8); b.writeUInt32BE(process.pid, 12); return { name: require('path').basename(f), mimeType: 'video/mp4', buffer: Buffer.concat([require('fs').readFileSync(f), b]) }; };
module.exports = { own, ok, wait, until, person, gateText, titles, local, direct, uidOf, shot, twoPeople, lettingFilter, done, URL, OWNER, DEV };
