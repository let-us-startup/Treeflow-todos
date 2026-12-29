// Trash in a team: out of sight for everyone at once, back with its comments and files, gone from the server after 3 days.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const { serve, store, log } = await require('./video-server')();
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser);
  for (const p of [A, B]) { await p.context().route(/\/api\/(video|file)/, serve); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  const T = (id, parentId, more = '') => `st.tasks.push({ id: '${id}', title: '${id}', parentId: ${parentId ? `'${parentId}'` : null}, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, order: 1 ${more} });`;
  const FILE = 'a'.repeat(32); store.set('main/file-' + FILE, { buf: Buffer.from('hi'), at: new Date(), httpMetadata: {}, customMetadata: {} });
  await local(A, T('Site') + T('Header', 'Site', `, files: [{ id: '${FILE}', name: 'a.txt', type: 'text/plain', size: 2, by: 'x', at: 1 }]`) + T('Other')); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3)); await local(B, T('Mine'));
  const names = (p) => p.evaluate(() => window.TreeFlowApp.getState().tasks.map(t => t.title).sort().join()), open = async (p) => { await p.tap('#btn-more'); await p.tap('#btn-open-trash'); await wait(250); }, list = async (p) => (await p.innerText('#trash-backdrop .video-body')).replace(/\s+/g, ' '), shut = (p) => p.click('#trash-backdrop [aria-label="Close"]');
  const server = (p, id) => p.evaluate(async (id) => { const T = window.__tfTeam, f = T.fb, d = (await f.getDocs(f.collection(T.teamRef, 'tasks'))).docs.find(x => x.id === id); return d ? d.data() : null; }, id);
  const del = async (p, id) => { await p.evaluate((t) => [...document.querySelectorAll('#task-output .task-row')].find(r => r.querySelector('.task-title-btn').textContent.trim() === t).querySelector('[title^="Edit"]').click(), id); await wait(400); await p.locator('#task-sheet').getByRole('button', { name: /^Delete/ }).first().click(); await wait(250); if (await p.isVisible('.del-yes')) await p.click('.del-yes'); };
  await until(async () => await names(A) === 'Header,Mine,Other,Site');
  await del(A, 'Site'); ok(await until(async () => await names(B) === 'Mine,Other'), 'gone for the team at once: ' + await names(B)); const d = await server(A, 'Header'); ok(d && d.trashedAt && d.trashRoot === 'Site' && d.trashedBy === await uidOf(A), 'kept on the server, marked');
  await open(A); ok(/Site 3 days left · 1 subtask · by you/.test(await list(A)), await list(A)); await shot(A, 'trash-team'); await open(B); ok(/Trash is empty/.test(await list(B)), "a member doesn't see what isn't theirs"); await shut(B);
  await A.click('.trash-back'); ok(await until(async () => await names(B) === 'Header,Mine,Other,Site') && (await server(B, 'Header')).files[0].id === FILE && !('trashedAt' in await server(B, 'Site')) && store.has('main/file-' + FILE), 'restored for the team, with its file'); await shut(A);
  // A member: only their own
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(), t = s.tasks.find(x => x.id === 'Other'); s.tasks = s.tasks.filter(x => x !== t); s.trash = [{ ...t, trashedAt: Date.now(), trashedBy: 'x', trashRoot: 'Other' }]; window.__tfTeam.onLocalSave(); }); await wait(600); ok(/Other/.test(await names(B)) && !(await server(A, 'Other')).trashedAt, "someone else's comes back");
  await del(B, 'Mine'); ok(await until(async () => !/Mine/.test(await names(A))), 'their own goes'); await open(B); ok(/Mine 3 days left · by you/.test(await list(B)) && await B.locator('.trash-drop').count() === 1, await list(B)); await open(A); ok(/Mine .*by /.test(await list(A)) && !/by you/.test(await list(A)), 'the owner sees it: ' + await list(A));
  await A.click('.trash-back'); ok(await until(async () => /Mine/.test(await names(B))) && await until(async () => /Trash is empty/.test(await list(B))), 'the owner can restore it; the open list follows'); await shut(A); await shut(B);
  await until(async () => /Mine/.test(await names(A)));
  // After 3 days: the owner's app deletes it on the server, and its file a minute later
  const past = Date.now() - 3.01 * 86400000; await direct(A, `for (const id of ['Site', 'Header']) await f.updateDoc(f.doc(T.teamRef, 'tasks', id), { trashedAt: ${past}, trashedBy: 'x', trashRoot: 'Site' });`);
  ok(await until(async () => await names(B) === 'Mine,Other'), 'out of sight'); await wait(500); const acts = await A.evaluate(async () => { const T = window.__tfTeam; return (await T.fb.getDocs(T.fb.collection(T.teamRef, 'activity'))).docs.length; });
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); ok(await until(async () => !(await server(A, 'Site')) && !(await server(A, 'Header')), 20000), 'gone from the server');
  ok(await A.evaluate(async () => { const T = window.__tfTeam; return (await T.fb.getDocs(T.fb.collection(T.teamRef, 'activity'))).docs.length; }) === acts, 'not logged a second time'); ok(await until(() => !store.has('main/file-' + FILE), 66000), 'and its file');
  await done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
