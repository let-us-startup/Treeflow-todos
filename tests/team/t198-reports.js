// Reports for today and yesterday, and "See finished tasks"; "Copy for AI" takes the references along; automatic copies are the owner's.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ub = await uidOf(B), ua = await uidOf(A);
  await local(A, `const day = (n) => { const d = new Date(); d.setHours(0, 5, 0, 0); d.setDate(d.getDate() - n); return d.getTime(); };
    const T = (id, by, at, x) => st.tasks.push({ id, title: id, parentId: null, completed: !!at, completedAt: at || null, completedBy: at ? by : null, assigneeUid: by, tagIds: [], createdAt: day(40), updatedAt: 1, estimateMin: 30, ...x });
    T('B today', a.ub, day(0)); T('B yesterday', a.ub, day(1)); T('B old', a.ub, day(20)); T('A yesterday', a.ua, day(1));
    T('Brief', a.ua, 0, { description: 'Fix the page.', video: { id: 'v1', dur: 9, by: a.ua, at: 1, brief: true }, files: [{ id: 'f1', type: 'link', url: 'https://stripe.com/checkout', size: 0, ref: true, at: 1, by: a.ua }, { id: 'f2', type: 'image/png', name: 'Look.png', size: 9, ref: true, at: 2, by: a.ua }, { id: 'f3', type: 'text/plain', name: 'other.txt', size: 9, at: 3, by: a.ua }] });`, { ub, ua });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 5));
  const open = async (p) => { await p.click('#btn-more'); await wait(150); await p.click('#team-menu-items [data-team="reports"]'); await wait(300); }, body = async (p) => (await p.innerText('#reports-backdrop .rp-body')).replace(/\s+/g, ' ');
  await open(A); ok(/^Today Yesterday This week Last week Last 4 weeks/.test(await body(A)), 'five ranges');
  const pick = async (p, r) => { await p.click(`#reports-backdrop [data-range="${r}"]`); await wait(150); return body(p); };
  let t = await pick(A, 'today'); ok(/ 1 tasks done 30m estimated work/.test(t) && /Dev Eloper 1 done/.test(t) && !/planned done/.test(t), 'today: ' + t.slice(0, 160)); await shot(A, 't198-reports');
  t = await pick(A, 'yesterday'); ok(/ 2 tasks done 1h estimated work/.test(t) && await A.locator('[data-finished]').count() === 2, 'yesterday'); ok(await A.evaluate(() => { const m = document.querySelector('#reports-backdrop .modal'); return m.scrollWidth <= m.clientWidth + 1; }), 'fits');
  await A.click(`[data-finished="${ub}"]`); await wait(400);
  const act = async (p) => (await p.innerText('#task-output')).replace(/\s+/g, ' '); t = await act(A); ok(!(await A.isVisible('#reports-backdrop.open')) && /B today/.test(t) && /B yesterday/.test(t) && !/A yesterday|B old|CREATED|\+ Created/.test(t), 'their finished tasks by day: ' + t);
  await open(A); await pick(A, 'month'); await A.click(`[data-finished="${ub}"]`); await wait(400); ok(/B old/.test(await act(A)), 'as far back as the range');
  // A teammate sees the same
  await open(B); await pick(B, 'yesterday'); await B.click(`[data-finished="${ua}"]`); await wait(400); ok(/A yesterday/.test(await act(B)) && !/B yesterday/.test(await act(B)), 'a teammate too');
  // Copy for AI
  await A.context().grantPermissions(['clipboard-read', 'clipboard-write']); await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; s.focusedTaskId = 'Brief'; window.TreeFlowApp.render(); });
  ok(await until(() => A.locator('.brief-copy').count()), 'Copy for AI is there'); await A.click('.brief-copy'); await wait(300); const c = await A.evaluate(() => navigator.clipboard.readText());
  ok(c === 'Brief\n\nFix the page.\n\nReferences:\n- https://stripe.com/checkout\n- Look.png (file on the task)\n\nAttachments:\n- other.txt (file on the task)', 'copied with its references: ' + JSON.stringify(c));
  // Copies: the owner's app only
  await wait(1500); for (const p of [A, B]) { await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); } await wait(7500);
  const n = (p) => p.evaluate(() => new Promise(ok => { const r = indexedDB.open('treeflow_copies', 1); r.onupgradeneeded = () => r.result.createObjectStore('copies', { keyPath: 'id' }); r.onsuccess = () => { const g = r.result.transaction('copies').objectStore('copies').getAll(); g.onsuccess = () => ok(g.result.map(x => x.count).join()); }; }));
  ok(await n(A) === '5' && await n(B) === '', `owner has one, teammate none: "${await n(A)}" "${await n(B)}"`);
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
