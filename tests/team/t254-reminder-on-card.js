// ⏰ on a task's card: the time of your own reminder, wherever the card shows, as long as it still rings. Teammates don't see it.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  await local(A, `[['main', 'Calls', null, {}], ['vip', 'Call Vipul', 'main', { dueDate: a[0], repeatDays: [0, 1, 2, 3, 4, 5, 6], estimateMin: 10 }], ['once', 'Send the bill', 'main', { dueDate: a[1] }], ['past', 'Old one', 'main', { dueDate: a[2] }], ['dir', 'Folder', null, { isFolder: true }]].forEach(([id, title, parentId, m], i) => st.tasks.push({ id, title, parentId, completed: false, tagIds: [], createdAt: Date.now() + i, updatedAt: 1, order: i, ...m }));`, [iso(0), iso(1), iso(-1)]);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 5));
  const row = (id) => `#task-output .task-row[data-task-id="${id}"] .remind-badge`, set = (id, rem) => A.evaluate(([id, rem]) => window.__tfTeam.setReminder(id, rem), [id, rem]), R = (time, on = 'due') => ({ time, on, days: [], set: 1 });
  await A.evaluate(() => window.TreeFlowApp.openTask('main')); await B.evaluate(() => window.TreeFlowApp.openTask('main')); await wait(300); ok(!await A.$('#task-output .remind-badge'), 'no reminder: nothing on the card');
  await set('vip', R('18:00')); await set('once', R('09:30')); await set('past', R('09:30')); await set('dir', R('09:30', 'daily'));
  ok(await until(async () => await A.isVisible(row('vip'))), 'a repeating subtask shows it by itself, without a reload'); ok(/^⏰ 6:00 PM\s*🔒$/.test((await A.innerText(row('vip'))).trim()), await A.innerText(row('vip'))); ok(/Every day/.test(await A.getAttribute(row('vip'), 'title')), 'and says when'); ok(await A.isVisible(row('once')) && !await A.$(row('past')), 'one that is over does not show'); await shot(A, 't254-rows');
  await wait(800); ok(!await B.$('.remind-badge'), 'a teammate sees none');
  // A tap: the reminder itself; the 🔒 only explains
  await A.tap(row('vip') + ' [data-only-me]'); await wait(200); ok(/Only you see this reminder/.test(await A.innerText('#only-me-backdrop')) && !await A.isVisible('#rem-time'), '🔒 explains'); await A.tap('#only-me-backdrop [aria-label="Close"]'); await wait(150);
  await A.tap(row('vip'), { position: { x: 12, y: 8 } }); await wait(300); ok(await A.isVisible('#rem-time') && await A.inputValue('#rem-time') === '18:00', 'a tap opens it'); await A.fill('#rem-time', '19:15'); await A.tap('.rem-set'); await A.tap('#btn-save-task'); ok(await until(async () => /7:15 PM/.test(await A.innerText(row('vip')))), 'changed: the card too');
  // The opened task, lists in Execute
  await A.evaluate(() => window.TreeFlowApp.openTask('vip')); await wait(300); ok(/7:15 PM/.test(await A.innerText('.focused-root-chips .remind-badge')), 'on the opened task'); await shot(A, 't254-opened');
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; s.personFilter = null; window.TreeFlowApp.render(); }); ok(!await A.$(row('dir')), 'folders have none'); await A.click('#mode-execute'); await wait(200); await A.click('#views-bar .view-chip:has-text("Timeline")'); ok(await until(() => A.isVisible(row('vip'))), 'in a list of Execute'); await A.setViewportSize({ width: 1280, height: 800 }); await wait(300); await shot(A, 't254-desk'); ok(await A.isVisible(row('vip')), 'on a computer');
  // Removed on another device, or done: gone
  await A.evaluate(() => { const T = window.__tfTeam; return T.fb.deleteDoc(T.fb.doc(T.db, 'users', T.user.uid, 'reminders', 'vip')); }); ok(await until(async () => !await A.$(row('vip'))), 'removed on another device: gone'); await local(A, `const t = st.tasks.find(t => t.id === 'once'); t.completed = true; t.completedAt = Date.now();`); await wait(300); ok(!await A.$(row('once')), 'done: gone');
  await browser.close(); done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
