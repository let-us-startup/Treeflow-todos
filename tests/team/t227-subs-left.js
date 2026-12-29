// After a task's "3/13 subtasks": how many are left for the one person picked. Never more than the unfinished ones.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const t = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: Date.now() }, x), g = (id, x) => t(id, { parentId: 'goal', ...x });
    st.tasks.push(t('goal', { title: 'App dev planning', isGoal: true }),
      g('b-done', { assigneeUid: a.ub, completed: true, completedAt: Date.now() }), g('b-open', { assigneeUid: a.ub }), g('b-open2', { assigneeUid: a.ub }), g('a-open', { assigneeUid: a.ua }), g('nobody'),
      g('holder'), t('in1', { parentId: 'holder', assigneeUid: a.ub }), t('in2', { parentId: 'holder', assigneeUid: a.ub }),
      g('holder2'), t('in3', { parentId: 'holder2', assigneeUid: a.ub, completed: true, completedAt: Date.now() }),
      g('both', { assigneeUids: [a.ua, a.ub], doneBy: { [a.ub]: Date.now() } }));`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 12));
  const pill = (p) => p.locator('.extra-group[data-group-id="goals"] .task-row[data-task-id="goal"] .subs-pill'), text = async (p) => (await pill(p).innerText()).replace(/\s+/g, ' ').trim();
  const show = async (p, who) => { await p.evaluate((who) => { document.getElementById('mode-execute').click(); const s = window.TreeFlowApp.getState(); s.personFilter = who; s.focusedTaskId = null; window.TreeFlowApp.render(); }, who); await wait(200); };
  // 8 directly inside, 1 finished. B: two open, one with B's work inside (counted once); not the finished ones, nor B's finished part of a shared one.
  await show(B, ub); ok(await text(B) === '1/8 subtasks · 3 left for you ›', 'your own: ' + await text(B)); await shot(B, 't227-you');
  await show(A, ub); ok(await text(A) === '1/8 subtasks · 3 left for Dev ›', 'someone else: ' + await text(A));
  await show(A, ua); ok(await text(A) === '1/8 subtasks · 2 left for you ›', 'the owner, with the shared one: ' + await text(A));
  await show(A, null); ok(await text(A) === '1/8 subtasks ›', 'Everyone: only the whole count: ' + await text(A));
  await show(A, [ua, ub]); ok(await text(A) === '1/8 subtasks ›', 'several people: only the whole count: ' + await text(A));
  // Finishing one brings both numbers along
  await local(B, `['b-open', 'b-open2', 'in1', 'in2'].forEach(id => Object.assign(st.tasks.find(t => t.id === id), { completed: true, completedAt: Date.now(), updatedAt: Date.now() }));`);
  await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'in2').completed));
  await local(A, `st.tasks.find(t => t.id === 'goal').assigneeUids = [a.ua, a.ub]; st.tasks.find(t => t.id === 'nobody').assigneeUid = a.ua; ['holder', 'holder2'].forEach(id => st.tasks.find(t => t.id === id).assigneeUid = a.ua);`, { ua, ub });
  await until(() => B.evaluate(() => (window.TreeFlowApp.getState().tasks.find(t => t.id === 'goal').assigneeUids || []).length === 2));
  await show(B, ub); ok(await text(B) === '3/8 subtasks ›', 'nothing left: only the whole count: ' + await text(B));
  // A long name on a narrow phone, and a computer: inside the card, and it still opens the subtasks
  await A.evaluate((u) => { window.__tfTeam.teamData.members[u].name = 'Venkatanarasimharajuvaripeta K'; }, ub);
  await local(A, `st.tasks.find(t => t.id === 'nobody').assigneeUid = a.ub;`, { ub }); 
  for (const w of [320, 1280]) {
    await A.setViewportSize({ width: w, height: 800 }); await show(A, ub);
    const m = await pill(A).evaluate(e => { const r = e.getBoundingClientRect(), c = e.closest('.task-row').getBoundingClientRect(); return { fits: r.right <= c.right && r.height < 30 && e.querySelector('.subs-words').getBoundingClientRect().right < e.lastElementChild.getBoundingClientRect().left, wide: document.documentElement.scrollWidth <= innerWidth, h: r.height }; });
    ok(m.fits && m.wide && /1 left for Venkat/.test(await text(A)), `${w} wide: ` + JSON.stringify(m)); await shot(A, 't227-' + w);
  }
  await pill(A).click(); await wait(300); ok(await A.evaluate(() => window.TreeFlowApp.getState().focusedTaskId) === 'goal', 'a tap opens the subtasks');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
