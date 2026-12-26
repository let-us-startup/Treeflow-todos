// Deleting in a team says it's for everyone, and doesn't ask when it isn't allowed. Time chips are each person's own, on all their devices.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `['one', 'two'].forEach((id, i) => st.tasks.push({ id, title: id, parentId: null, completed: false, tagIds: [], createdAt: i + 1 }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  const del = async (p, id) => { await p.locator(`#task-output .task-row[data-task-id="${id}"] [title*="Edit"]`).first().tap(); await wait(400); await p.tap('#btn-delete-task'); await wait(300); };
  await A.tap('#mode-plan'); await B.tap('#mode-plan'); await wait(300);
  await del(B, 'one'); ok(!(await B.isVisible('#delete-task-backdrop.open')) && /only delete tasks you created/.test(await B.textContent('#toast')), "not theirs: says why, doesn't ask");
  await del(A, 'one'); ok(/deleted for the whole team/.test(await A.innerText('#delete-task-backdrop')), 'for the whole team'); await shot(A, 'team-delete'); await A.tap('.del-yes'); ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 1)), 'gone for everyone');
  await A.locator('#task-output .task-row[data-task-id="two"] [data-quick="est"]').first().tap(); await wait(250); await A.fill('.est-menu .est-custom input', '45'); await A.tap('.est-menu .est-keep'); await wait(1500);
  const pref = await A.evaluate(async () => { const T = window.__tfTeam, s = await T.fb.getDoc(T.fb.doc(T.db, 'users', T.user.uid, 'prefs', 'ui')); return s.data().estimatePicks; }); ok(JSON.stringify(pref) === '[5,15,30,45,60,120,240]', 'saved for their other devices: ' + JSON.stringify(pref));
  // The same person changes them on another device
  await A.evaluate(async () => { const T = window.__tfTeam, s = await T.fb.getDoc(T.fb.doc(T.db, 'users', T.user.uid, 'prefs', 'ui')); T.applyFolds({ metadata: {}, exists: () => true, data: () => ({ ...s.data(), estimatePicks: [7] }) }); }); ok(await until(() => A.evaluate(() => JSON.stringify(window.TreeFlowApp.getState().estimatePicks) === '[7]')), 'and taken over from them'); ok(await B.evaluate(() => window.TreeFlowApp.getState().estimatePicks === undefined), "the other person's chips are their own");
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
