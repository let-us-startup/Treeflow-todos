// 🔒 in the comment box: a private comment is only for the one who wrote it, in the app and by the rules.
const { chromium } = require('playwright');
const { ok, wait, until, local, direct, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), a = await uidOf(A), b = await uidOf(B);
  for (const p of [A, B]) await local(p, "st.activeViewId = 'view-all'; st.personFilter = null;");
  await local(A, `const n = Date.now(), T = (id, m) => ({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, ...m }); st.tasks.push(T('Pay', { assigneeUid: a[1] }), T('Quiet', { assigneeUid: a[1] }));`, [a, b]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  await A.evaluate(() => { window.__told = 0; const T = window.__tfTeam; T.tell = () => { window.__told++; }; });
  const open = (p, id) => p.evaluate((i) => window.TreeFlowApp.team.openComments(i), id), close = (p) => p.click('#comments-page .cp-head .btn');
  const text = (p) => p.innerText('#comments-page .st-list'), box = A.locator('#comments-page textarea'), lock = A.locator('#comments-page .pv-lock'), on = async () => await lock.getAttribute('aria-pressed') === 'true';
  const badge = (p, id) => p.evaluate((i) => { const c = [...document.querySelectorAll('.task-row, [data-task-id], [data-id]')].find(e => (e.dataset.taskId || e.dataset.id) === i && e.querySelector('.comments-badge')); return c ? c.querySelector('.comments-badge').textContent.trim() : ''; }, id);
  // Off by default; a normal comment stays as it was
  await open(A, 'Pay'); ok(!(await on()) && !(await A.isVisible('#comments-page .pv-note')), 'off by default');
  await box.fill('For everyone'); await box.press('Enter'); await until(async () => /For everyone/.test(await text(A)));
  await lock.tap(); ok(await on() && /Only you will see this/.test(await A.innerText('#comments-page .pv-note')) && await box.evaluate(e => document.activeElement === e), 'on: it says so, and you can type');
  await box.pressSequentially('Secret @'); ok(!(await A.locator('#comments-page .at-list button').count()) || !(await A.isVisible('#comments-page .at-list')), 'nobody to tag in a private one'); await shot(A, 't203-write');
  await box.pressSequentially('Dev <b>plan</b>'); await until(() => A.evaluate(() => window.__told === 1)); const told = await A.evaluate(() => window.__told); await box.press('Enter');
  ok(await until(async () => /Secret @Dev <b>plan<\/b>\s+🔒 Only you/.test(await text(A))) && (await text(A)).split('🔒').length === 2, 'mine, marked; the other one not'); await shot(A, 't203-sent');
  ok(await on(), 'stays on for the next one'); ok(await A.evaluate(() => window.__told) === told, 'nobody is told');
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
  // Only a private comment on this task; the draft keeps its lock
  await open(A, 'Quiet'); ok(!(await on()), 'another task: off again'); await lock.tap(); await box.fill('Half a secret'); await close(A); await open(A, 'Quiet'); ok(await on() && await box.inputValue() === 'Half a secret', 'an unsent private one is still private');
  await box.press('Enter'); await until(async () => /Half a secret/.test(await text(A))); await close(A); await wait(800);
  // The other person: nothing anywhere
  await open(B, 'Pay'); await until(async () => /For everyone/.test(await text(B))); await wait(500); ok(!/Secret|🔒/.test(await text(B)), 'comments page: not for others'); await close(B);
  ok(await B.evaluate(() => { const t = window.TreeFlowApp.getState().tasks; return t.find(x => x.id === 'Pay').commentCount === 1 && !t.find(x => x.id === 'Quiet').commentCount && !t.find(x => x.id === 'Quiet').lastComment; }), 'no count, no latest comment on the task');
  ok(await until(async () => await badge(A, 'Pay') === '💬 2') && await badge(A, 'Quiet') === '💬 1' && await badge(B, 'Pay') === '💬 1' && await badge(B, 'Quiet') === '', 'the number on the task: ' + [await badge(A, 'Pay'), await badge(A, 'Quiet'), await badge(B, 'Pay'), await badge(B, 'Quiet')].join());
  const all = async (p) => { await p.click('#mode-recent'); await p.click('[data-act-type="comment"]'); await wait(500); return p.innerText('#task-output'); };
  const bs = await all(B), as = await all(A); ok(!/secret|🔒|Quiet/i.test(bs) && /For everyone/.test(bs), 'Activity, Comments: not for others'); ok(/You: 🔒 Half a secret/.test(as) && /You: 🔒 Secret/.test(as), 'there for me, marked: ' + as.replace(/\s+/g, ' ').slice(0, 200)); await shot(A, 't203-all');
  ok(await B.evaluate(async () => { const T = window.__tfTeam, f = T.fb; return !(await f.getDocs(f.collection(T.teamRef, 'activity'))).docs.some(d => /secret/i.test(JSON.stringify(d.data()))); }), 'nothing in the activity log');
  // The rules: not by a direct read or write either, and the owner can't read a member's
  ok(/permission-denied/.test(await direct(B, `await f.getDocs(f.collection(T.db, 'users', '${a}', 'private'));`)), 'rules: a member cannot read them');
  ok(/permission-denied/.test(await direct(A, `await f.getDocs(f.collection(T.db, 'users', '${b}', 'private'));`)), 'rules: nor the owner a member\'s');
  ok(/permission-denied/.test(await direct(B, `await f.setDoc(f.doc(T.db, 'users', '${a}', 'private', 'x'), { taskId: 'Pay', text: 'x', at: 1 });`)), 'rules: nobody writes in yours');
  // On the card, in the Edit box, after a reload; and deleting
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready && window.__tfTeam.privates.size === 2)); await A.evaluate(() => window.TreeFlowApp.openTask('Pay'));
  ok(await until(async () => /2 comments/.test(await A.innerText('#focused-root-comments')) && /🔒 Secret/.test(await A.innerText('#focused-root-comments'))), 'on the card, after a reload');
  await A.locator('#focused-root-edit-btn').tap(); await until(() => A.isVisible('#task-sheet.open .st-new')); await A.locator('#task-sheet .pv-lock').tap(); await A.fill('#task-sheet .st-new textarea', 'From the box'); await A.locator('#task-sheet .st-new .btn-primary').tap();
  ok(await until(async () => /From the box\s+🔒 Only you/.test(await A.innerText('#sheet-team .st-list'))), 'the same in the Edit box'); await A.locator('#sheet-team .st-new').scrollIntoViewIfNeeded(); await shot(A, 't203-sheet');
  A.on('dialog', d => d.accept()); await A.locator('#sheet-team .st-comment', { hasText: 'From the box' }).locator('.st-del').tap();
  ok(await until(async () => !/From the box/.test(await A.innerText('#sheet-team .st-list'))) && /For everyone/.test(await A.innerText('#sheet-team .st-list')), 'deleted'); await wait(300);
  ok(await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(x => x.id === 'Pay').commentCount === 1), 'the count for everyone stays');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
