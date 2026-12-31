// Automatic copies (one a day, 7 days, on this device) and "Due today / tomorrow / yesterday".
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ ...devices['iPhone 13'], acceptDownloads: true })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; }, KEY = 'treeflow_state_v1', wait = (ms) => p.waitForTimeout(ms);
  await p.goto('file://' + path.resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await wait(200);
  const iso = (n) => p.evaluate((n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); }, n), D = {}; for (const n of [-9, -7, -6, -2, -1, 0, 1, 2]) D[n] = await iso(n);
  const T = (id, more = {}) => ({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: 5, updatedAt: 5, order: 1, ...more }), titles = () => p.evaluate(() => window.TreeFlowApp.getState().tasks.map(t => t.title).sort().join());
  const seed = async (tasks) => { await p.evaluate(([k, tasks]) => { const s = window.TreeFlowApp.getState(); s.tasks = tasks; s.trash = []; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, tasks]); await p.reload(); await wait(300); await p.click('#mode-plan'); await wait(200); };
  const copies = () => p.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('treeflow_copies', 1); r.onupgradeneeded = () => r.result.createObjectStore('copies', { keyPath: 'id' }); r.onsuccess = () => { const g = r.result.transaction('copies').objectStore('copies').getAll(); g.onsuccess = () => { r.result.close(); ok(g.result); }; }; r.onerror = no; }));
  await seed([T('Late', { dueDate: D[-2] }), T('Yest', { dueDate: D[-1] }), T('Now', { dueDate: D[0] }), T('Next', { dueDate: D[1] }), T('Far', { dueDate: D[2] }), T('Part', { parentId: 'Far' })]);
  const out = (await p.innerText('#task-output')).replace(/\s+/g, ' ');
  ok(/Yest (?:Open )?Due yesterday/.test(out) && /Now (?:Open )?Due today/.test(out) && /Next (?:Open )?Due tomorrow/.test(out) && /Late (?:Open )?Due [A-Z][a-z]{2} \d/.test(out) && /Far .*Due [A-Z][a-z]{2} \d/.test(out), 'due words: ' + out);
  const openIt = async () => { await p.tap('#btn-more'); await p.tap('#btn-open-data'); await wait(300); }, shut = () => p.click('#btn-close-data-modal');
  await openIt(); ok(!(await p.isVisible('#copies-section')), 'no copies yet: nothing extra shown'); await shut();
  await wait(6500); let c = await copies(); ok(c.length === 1 && c[0].day === D[0] && c[0].count === 6, 'a copy of today by itself');
  // Older days: seven are kept
  await p.evaluate((D) => new Promise((ok) => { const r = indexedDB.open('treeflow_copies', 1); r.onsuccess = () => { const tx = r.result.transaction('copies', 'readwrite'), s = tx.objectStore('copies'); const g = s.getAll(); g.onsuccess = () => { [-9, -7, -6, -1].forEach(n => s.put({ ...g.result[0], id: 'me|' + D[n], day: D[n] })); s.put({ ...g.result[0], id: 'team:x|' + D[-1], of: 'team:x', day: D[-1] }); }; tx.oncomplete = () => { r.result.close(); ok(); }; }; }), D);
  await seed([T('Late'), T('Renamed', { id: 'Yest' }), T('New', { createdAt: 9 })]); await wait(6500);
  c = (await copies()).filter(x => x.of === 'me').map(x => x.day).sort(); ok(c.join() === [D[-6], D[-1], D[0]].join(), 'older than 7 days go, today stays as it was: ' + c);
  await openIt(); const box = (await p.innerText('#copies-section')).replace(/\s+/g, ' '); ok(/Today 6 tasks Download Bring back Yesterday 6 tasks/.test(box) && (await p.locator('.copy-row').count()) === 3, 'listed, another space’s copy is not: ' + box);
  ok(await p.evaluate(() => { const m = document.querySelector('#data-modal-backdrop .modal'); return m.scrollWidth <= m.clientWidth + 1; }), 'fits');
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/t198-copies.png') });
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('[data-copy-save]').nth(1).tap()]); ok(d.suggestedFilename() === `treeflow-backup-${D[-1]}.json` && JSON.parse(fs.readFileSync(await d.path(), 'utf8')).state.tasks.length === 6, 'Download: ' + d.suggestedFilename());
  await p.locator('[data-copy-back]').first().tap(); await wait(300); ok(/Automatic copy · saved .* · 6 tasks/.test(await p.innerText('#import-summary')) && await p.isChecked('#import-mode-merge'), 'Bring back shows what it is first');
  await p.click('#btn-import-confirm'); await wait(400); ok(await titles() === 'Far,Late,New,Next,Now,Part,Renamed', 'only what is missing comes back, a renamed task is not doubled: ' + await titles());
  ok(await p.evaluate(() => { const t = window.TreeFlowApp.getState().tasks, f = t.find(x => x.title === 'Far'); return t.find(x => x.title === 'Part').parentId === f.id; }), 'subtasks under their task');
  await p.locator('#toast button').first().click(); await wait(300); ok(await titles() === 'Late,New,Renamed', 'Undo');
  ok(!errs.length, 'no errors ' + errs); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
