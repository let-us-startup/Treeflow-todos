// The pinned start place in a team: only the owner pins it, and it reaches everyone.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser);
  await local(A, `let n = 0; const T = (id, title, parentId) => st.tasks.push({ id, title, parentId: parentId || null, completed: false, tagIds: [], createdAt: Date.now() + ++n, updatedAt: Date.now(), order: n }); T('app', 'App dev'); T('ft', 'Features', 'app'); T('f1', 'Edit page', 'ft'); T('of', 'Office'); T('of1', 'Rent', 'of');`);
  ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 5)), 'the tasks reach the teammate');
  for (const p of [A, B]) await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; s.promptTimeTag = false; window.TreeFlowApp.render(); });
  const open = async (p) => { await p.click('#fab-add-task'); await wait(350); await p.click('#loc-trigger'); await wait(100); }, rows = (p) => p.$$eval('#loc-dd-list .loc-opt-name', l => l.map(e => e.textContent).join(' | ')), pin = (p) => p.evaluate(() => window.TreeFlowApp.team.startPlace());
  const arrow = (p, t) => p.click(`#loc-dd-list .loc-opt:not(.recent):has(> .loc-opt-name:text-is("${t}")) .loc-twisty`), shut = async (p) => { await p.evaluate(() => document.querySelector('#sheet-grab').click()); await wait(350); };
  await open(A); await arrow(A, 'App dev'); await arrow(A, 'Features'); ok(/🔒/.test(await A.textContent('[data-pin="ft"]')), 'the pin has a 🔒'); await A.click('[data-pin="ft"]'); await wait(100);
  ok(await rows(A) === 'Features | Edit page | Add here' && /Everyone's place list now starts in “Features”/.test(await A.textContent('#toast')), 'the owner pins it: ' + await rows(A)); await A.screenshot({ path: 'screenshots/t230-owner.png' });
  ok(await until(async () => await pin(B) === 'ft'), 'it reaches the teammate');
  await open(B); ok(await B.textContent('#loc-trigger-text') === 'App dev›Features' && await rows(B) === 'Features | Edit page | Add here' && await B.isVisible('#loc-tabs'), 'their list starts there: ' + await rows(B)); ok(!(await B.$('.loc-pin')), 'without pins'); await B.screenshot({ path: 'screenshots/t230-mate.png' });
  await B.click('#loc-tab-all'); await wait(80); ok(/Office/.test(await rows(B)), 'Everywhere works'); await B.click('#loc-dd-list .loc-opt-name:text-is("Office")'); await wait(100); await B.fill('#task-title-input', 'Chairs'); await B.click('#btn-save-task');
  ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Chairs' && t.parentId === 'of'))), 'a task in another place is saved there');
  await B.evaluate(() => window.TreeFlowApp.team.saveStartPlace('of')); await wait(300); ok(await pin(B) === 'ft' && await direct(B, `await f.updateDoc(T.teamRef, { "settings.startPlace": "of" })`) !== 'allowed', 'a teammate cannot change it, the server refuses too');
  await A.click('[data-pin="ft"]'); ok(await until(async () => await pin(B) === null), 'removed for everyone'); await A.click('#toast button'); ok(await until(async () => await pin(B) === 'ft'), 'Undo brings it back');
  await shut(A); await local(A, `const t = st.tasks.find(t => t.id === 'ft'); t.completed = true; t.completedAt = t.updatedAt = Date.now();`); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'ft').completed));
  await wait(500); await open(B); ok(!(await B.isVisible('#loc-tabs')), 'done: the list is as before');
  await done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
