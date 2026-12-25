// A–Z: a member's switch is theirs alone; the owner can save the order for everyone, who can still change it after.
const { chromium } = require('playwright');
const { ok, wait, until, local, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  await local(A, `['Zoo','Bank','Apple'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i, isGoal: t === 'Zoo' }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  const plan = async (p) => { await p.evaluate(() => { document.getElementById('mode-plan').click(); window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await wait(250); }, rows = (p) => p.$$eval('#task-output .task-row', e => e.map(x => x.dataset.taskId).join()), OWN = 'Zoo,Bank,Apple', AZ = 'Apple,Bank,Zoo';
  await plan(A); await plan(B); ok(await rows(A) === OWN && await rows(B) === OWN, 'own order to begin with');
  await B.tap('#btn-az'); await wait(300); ok(await rows(B) === AZ && await rows(A) === OWN && !(await B.isVisible('#pick-backdrop.open')), 'a member: one tap, only for them'); await B.tap('#btn-az'); await wait(200);
  await A.tap('#btn-az'); await wait(250); await A.tap('#pick-backdrop .pick-item:has-text("A to Z")'); await wait(300); ok(await rows(A) === AZ && await rows(B) === OWN && await A.isVisible('#pick-backdrop.open'), 'the owner picks A to Z: only for them so far'); await shot(A, 'az-owner');
  await A.tap('#pick-backdrop .pick-link'); ok(await until(async () => await rows(B) === AZ), 'Save for the whole team: everyone gets it');
  await B.tap('#btn-az'); await wait(300); await B.reload(); await wait(2000); await plan(B); ok(await rows(B) === OWN && await rows(A) === AZ, 'a member can still change theirs, and it stays');
  await A.tap('#btn-az'); await wait(200); await A.tap('#pick-backdrop .pick-item:has-text("Your own order")'); await wait(200); await A.tap('#pick-backdrop .pick-link'); ok(await until(async () => await rows(A) === OWN), 'and back');
  const dl = async (p) => { await p.evaluate(() => { document.getElementById('mode-execute').click(); }); await wait(200); await p.locator('#views-bar .view-chip', { hasText: 'Deadlines' }).first().click(); await wait(250); }, goals = (p) => p.locator('.extra-group[data-group-id="goals"]').count();
  await dl(A); await dl(B); ok(!(await goals(A)) && !(await goals(B)), 'Goals box hidden for both'); await A.evaluate(() => { document.getElementById('chk-show-goals').click(); document.getElementById('btn-drawer-update-view').click(); }); ok(await until(async () => await goals(B) === 1), 'turned on and saved by the owner: everyone gets it');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
