// Recents in a team: the person filter shows that person's tasks, and each card says who did the last thing.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const t = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: Date.now() - 9e6, updatedAt: Date.now() - 9e6 }, x);
    st.tasks.push(t('a', 'Owner job', { assigneeUid: a.ua }), t('b', 'Dev job', { assigneeUid: a.ub }), t('c', 'Nobody job'));`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  await local(B, `const t = st.tasks.find(t => t.id === 'b'); t.title = 'Dev job two'; t.updatedAt = Date.now();`);
  const show = (p, who) => p.evaluate((who) => { const s = window.TreeFlowApp.getState(); s.personFilter = who; s.focusedTaskId = null; window.TreeFlowApp.render(); document.getElementById('mode-recent').click(); document.querySelector('[data-act-type="recents"]').click(); }, who);
  const rows = (p) => p.$$eval('#task-output > .task-list .task-row', e => e.map(r => r.querySelector('.task-title-btn').textContent.trim() + ' — ' + r.querySelector('.row-activity').textContent));
  await show(A, null);
  ok(await until(async () => /^Dev job two — Edited · .* · Dev$/.test((await rows(A))[0])), 'newest on top, live, with who: ' + (await rows(A)).join(' | '));
  ok((await rows(A)).length === 3, 'Everyone: all tasks');
  await show(A, ub); ok((await rows(A)).length === 1 && /^Dev job two/.test((await rows(A))[0]), 'one person: their tasks');
  await show(A, [ua, '__none']); ok((await rows(A)).map(x => x.split(' — ')[0]).sort().join() === 'Nobody job,Owner job', 'several people');
  await A.evaluate(() => document.querySelector('[data-act-type="changed"]').click());
  await show(A, null); await A.evaluate(() => document.querySelector('[data-act-type="changed"]').click());
  ok(await until(async () => /Dev job two/.test(await A.textContent('#task-output'))), 'back to another chip: the log loads again');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
