// "@" in a comment: the list of people, tags in colour, a dot for whoever is tagged, and who is told.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  for (const p of [A, B]) await local(p, "st.activeViewId = 'view-all'; st.personFilter = null;");
  await local(A, `const T = (id, m) => ({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, ...m }); st.tasks.push(T('Pay', { assigneeUid: a[0] }), T('Dev', { assigneeUid: a[1] }));`, [a, b]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  // Two more people with the same first name, only for the list
  await A.evaluate(() => { const m = window.__tfTeam.teamData.members; m.x1 = { name: 'Priya Sharma', email: 'p1@test.dev' }; m.x2 = { name: 'Priya Rao', email: 'p2@test.dev' }; window.__told = []; window.__tfTeam.tell = (l) => window.__told.push(l.map(n => n.u)); });
  const told = () => A.evaluate(() => (window.__told.at(-1) || []).slice().sort().join());
  await A.evaluate(() => window.TreeFlowApp.team.openComments('Pay')); const box = A.locator('#comments-page textarea'), names = () => A.$$eval('#comments-page .at-list:not([hidden]) b', e => e.map(x => x.textContent).join());
  await box.tap(); await box.pressSequentially('Hi '); ok(await names() === '', 'no list yet'); await box.pressSequentially('@'); ok(await names() === 'Dev Eloper,Priya Rao,Priya Sharma,@all', 'everyone but me, and all: ' + await names());
  await shot(A, 't202-list'); await box.pressSequentially('pri'); ok(await names() === 'Priya Rao,Priya Sharma', 'what fits'); await box.pressSequentially('zz'); ok(await names() === '', 'nobody fits: no list');
  await box.fill('Hi @'); await box.press('End'); await A.evaluate(() => document.querySelector('#comments-page textarea').dispatchEvent(new Event('input')));
  await A.locator('#comments-page .at-list button', { hasText: 'Dev Eloper' }).tap(); ok(await box.inputValue() === 'Hi @Dev Eloper ', 'put in the text'); ok(await names() === '' && await box.evaluate(e => document.activeElement === e), 'list closed, still typing');
  await box.pressSequentially('see <b>this</b>'); await A.tap('#comments-page .st-new .btn-primary'); ok(await until(() => A.$$eval('#comments-page .at-tag', e => e.map(x => x.textContent).join() === '@Dev Eloper')), 'the tag in colour'); ok(/see <b>this<\/b>/.test(await A.innerText('#comments-page .st-text')), 'the rest as typed');
  ok(await until(async () => await told() === b), 'only the tagged one is told'); const dot = (id) => B.evaluate((i) => window.__tfTeam.unread(window.TreeFlowApp.getState().tasks.find(t => t.id === i)), id);
  ok(await until(() => dot('Pay')), "tagged on somebody else's task: a dot"); await shot(A, 't202-sent');
  // Enter picks from the list, then sends; writing after it keeps the dot
  await box.pressSequentially('@al'); await box.press('Enter'); ok(await box.inputValue() === '@all ', 'Enter picks'); await box.press('Enter'); ok(await until(async () => await told() === [b, 'x1', 'x2'].sort().join()), '@all: everyone but me');
  const n = await A.evaluate(() => window.__told.length); await box.fill('no tag here'); await box.press('Enter'); await until(() => A.evaluate((n) => window.__told.length > n, n)); ok(await told() === '', 'no tag, and nobody else assigned: nobody is told'); await wait(500); ok(await dot('Pay'), 'the dot stays');
  await B.evaluate(() => window.TreeFlowApp.team.openComments('Pay')); ok(await until(async () => !(await dot('Pay'))), 'read: gone');
  const who = (t) => A.evaluate((t) => window.__tfTeam.tagsIn(t).map(g => g.uids.length + t.slice(g.at, g.end)).join('|'), t);
  ok(await who('@dev, @Priya and @Priya Rao. a@all.com @allan (@ALL)') === '1@dev|1@Priya Rao|4@ALL', 'by hand: ' + await who('@dev, @Priya and @Priya Rao. a@all.com @allan (@ALL)'));
  // Without a tag the task's own people still get their dot. Escape closes only the list.
  await B.evaluate(() => window.TreeFlowApp.team.closeCommentsPage && window.TreeFlowApp.team.closeCommentsPage()); await A.evaluate(() => window.TreeFlowApp.team.sendMessage('Dev', 'plain')); ok(await until(() => dot('Dev')), 'your own task: the dot as before'); ok(await until(async () => await told() === b), 'assigned: told without a tag');
  await A.evaluate(() => window.TreeFlowApp.team.sendMessage('Dev', 'Hi @Dev Eloper')); ok(await until(() => A.evaluate(() => window.__told.length > 3)) && await told() === b, 'assigned and tagged: told once'); await A.evaluate(() => window.TreeFlowApp.team.sendMessage('Dev', '@Priya Rao look')); ok(await until(async () => await told() === [b, 'x2'].sort().join()), 'someone else tagged: both');
  await B.evaluate(() => { window.__told = []; window.__tfTeam.tell = (l) => window.__told.push(l.map(n => n.u)); return window.TreeFlowApp.team.sendMessage('Pay', 'from the other side'); }); ok(await until(() => B.evaluate((a) => window.__told.length === 1 && window.__told[0].join() === a, a)), 'the other way round too');
  await B.evaluate(() => { window.__told = []; return window.TreeFlowApp.team.sendMessage('Dev', 'a question'); }); ok(await until(() => B.evaluate((a) => window.__told.length === 1 && window.__told[0].join() === a, a)), 'who made the task is told, also when it is given to someone else');
  await local(A, `st.tasks.push({ id: 'Sub', title: 'Sub', description: '', parentId: 'Dev', completed: false, tagIds: [], createdAt: 1, updatedAt: 1 });`); await until(() => A.evaluate(() => window.__tfTeam.remoteTasks.has('Sub'))); await A.evaluate(() => { window.__told = []; return window.TreeFlowApp.team.sendMessage('Sub', 'below'); }); ok(await until(async () => await told() === b), 'a subtask: the people of the task above it');
  await box.pressSequentially('@'); await box.press('Escape'); ok(await names() === '' && await A.isVisible('#comments-page'), 'Escape closes the list first'); await box.press('Escape'); ok(!(await A.isVisible('#comments-page')), 'then the page');
  // The same in the box of a task
  await A.evaluate(() => window.TreeFlowApp.openTask('Pay')); await A.locator('#focused-root-edit-btn').tap(); await until(() => A.isVisible('#task-sheet.open'));
  const sheet = A.locator('#task-sheet .st-new textarea');
  if (await until(() => sheet.isVisible(), 3000)) { await sheet.scrollIntoViewIfNeeded(); await sheet.tap(); await sheet.pressSequentially('@d'); const b1 = A.locator('#task-sheet .at-list button').first(); ok(/Dev Eloper/.test(await b1.innerText()), 'the list in the Edit box'); await wait(300); await shot(A, 't202-sheet'); await sheet.press('Escape'); ok(await A.isVisible('#task-sheet.open') && !(await b1.isVisible()), 'Escape: only the list'); await sheet.pressSequentially('e'); await b1.tap(); ok(await sheet.inputValue() === '@Dev Eloper ', 'picked'); await sheet.press('Enter'); ok(await until(async () => await told() === b), 'and told'); }
  else ok(false, 'no comment box in the Edit box');
  await A.setViewportSize({ width: 1200, height: 800 });
  await A.evaluate(() => window.__tfTeam.askPush()); ok(/like @Olivia or @all/.test(await A.innerText('#push-ask')), 'the question uses your own name'); await shot(A, 't202-ask');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
