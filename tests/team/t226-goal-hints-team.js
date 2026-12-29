// Suggested goals in a team: only for the people with work inside, and for the owner; a choice counts for everyone.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser), ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const t = (id, x) => Object.assign({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: Date.now() }, x);
    const sub = (id, who) => [0, 1, 2].map(i => t(id + i, { parentId: id, assigneeUid: who[i] || null }));
    st.tasks.push(t('mixed'), ...sub('mixed', [a.ua, a.ub]), t('whole', { assigneeUid: a.ub }), ...sub('whole', []), t('owners', { assigneeUid: a.ua }), ...sub('owners', []), t('nobody'), ...sub('nobody', []));`, { ua, ub });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 16));
  const G = '.extra-group[data-group-id="goals"]', hints = (p) => p.$$eval(G + ' .goal-hint', e => e.map(x => x.dataset.hint).sort().join()), text = (p) => p.innerText(G);
  const show = async (p, who) => { await p.evaluate((who) => { document.getElementById('mode-execute').click(); const s = window.TreeFlowApp.getState(); s.personFilter = who; s.focusedTaskId = null; window.TreeFlowApp.render(); }, who); await wait(200); };
  await show(B, ub); ok(await hints(B) === 'mixed,whole', 'Mine: a subtask of mine, or the whole task: ' + await hints(B));
  await show(B, null); ok(await hints(B) === 'mixed,whole', 'Everyone: still only mine for a teammate: ' + await hints(B));
  await show(A, null); ok(await hints(A) === 'mixed,nobody,owners' && /1 more after these/.test(await text(A)), 'the owner gets all, three at a time: ' + await hints(A));
  await B.click(`${G} [data-hint="mixed"] .goal-yes`);
  ok(await until(async () => /mixed/.test(await A.$$eval(G + ' .task-row', e => e.map(x => x.dataset.taskId).join()))), 'a teammate picks it: a goal for the owner too');
  await B.click(G + ' .goal-hint-line'); await wait(200); await B.click(`${G} [data-hint="whole"] .goal-no`);
  ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'whole').notGoal === true)), '✕ counts for everyone');
  await wait(300); ok(/2 suggested goals/.test(await text(A)), 'the owner has the two others left');
  await show(B, ub); ok(!/suggested/.test(await text(B)), 'nothing left for the teammate');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
