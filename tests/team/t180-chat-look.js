// The Chat look in a team: just me or the whole team, live messages, photos, a message with a photo becomes a task, who may delete.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
const look = (p) => p.evaluate(() => window.TreeFlowApp.lookNow());
const pick = async (p, id) => { await p.click('#' + id); await wait(150); };
const choose = async (p, v) => { await p.click('#btn-more'); await p.click('#btn-look'); await pick(p, 'look-' + v); };
const st = (p, src) => p.evaluate((s) => new Function('st', 'return ' + s)(window.TreeFlowApp.getState()), src);
const menu = (p, text) => p.locator('.chat-msg', { hasText: text }).locator('.chat-b').click({ button: 'right', position: { x: 8, y: 8 } });
const say = async (p, text) => { await p.fill('.chat-type textarea', text); await p.click('[data-do=send]'); };
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), srv = await require('./video-server')();
  for (const x of [A, B]) await x.context().route(/\/api\/(video|file)/, srv.serve);
  const a = await uidOf(A), b = await uidOf(B);
  for (const p of [A, B]) await local(p, "st.activeViewId = 'view-all'; st.personFilter = null;");
  await local(A, `const n = Date.now(), T = (id, title, parentId, h, m) => ({ id, title, description: '', dueDate: '', startDate: '', estimateMin: null, parentId, completed: false, tagIds: [], createdAt: n - h * 3600000, updatedAt: n - h * 3600000, assigneeUid: null, ...m });
    st.tasks.push(T('pay', 'Payments app', null, 30, { assigneeUid: a[1] }), T('otp', 'Fix OTP', 'pay', 2, { assigneeUid: a[1] }), T('login', 'Login', 'pay', 20), T('web', 'Website', null, 50));`, [a, b]);
  await until(() => st(B, "st.tasks.length === 4"));

  // Just me
  await choose(A, 'chat');
  ok(await A.locator('#look-me').isVisible() && await A.locator('#look-team').isVisible(), 'the owner is asked: just me or the whole team');
  await shot(A, 't180-team-forwhom');
  await pick(A, 'look-me'); await wait(800);
  ok(await look(A) === 'chat' && await look(B) === 'classic', 'just me: only the owner has it');
  await choose(A, 'chat'); await pick(A, 'look-team');
  ok(await until(async () => await look(B) === 'chat' && await B.locator('.ch-it').count() === 2), 'whole team: the other screen changes too');
  await choose(B, 'classic');
  ok(await look(B) === 'classic' && await B.locator('#look-team').count() === 0 || !(await B.isVisible('#look-team')), 'a member is not asked, and goes back on their own');
  await wait(1500);
  ok(await look(A) === 'chat' && await look(B) === 'classic', 'the owner keeps theirs');
  await B.reload(); await until(() => B.evaluate(() => window.__tfTeam && window.__tfTeam.ready)); await wait(500);
  ok(await look(B) === 'classic', 'their own choice stays after a reload');
  ok(await B.evaluate(async () => { const T = window.__tfTeam, d = await T.fb.getDoc(T.fb.doc(T.db, 'users', T.user.uid, 'prefs', 'ui')); return d.exists() && d.data().look && d.data().look.v; }) === 'classic', 'and is kept for their other devices');
  await choose(B, 'chat');

  // Live messages
  for (const p of [A, B]) await p.click('.ch-it >> text=Payments app');
  await say(B, 'OTP is failing on some phones');
  ok(await until(() => A.locator('.chat-msg:not(.me)', { hasText: 'OTP is failing' }).count()), 'a message arrives, on the left');
  ok(await A.locator('.chat-from').innerText() === 'Dev' && await B.locator('.chat-msg.me').count() === 1, 'with their name; mine on the right');
  await say(A, 'Good, test it once');
  await until(() => B.locator('.chat-msg:not(.me)').count());
  ok(await st(A, "st.tasks.find(t => t.id === 'pay').commentCount === 2"), 'they are the comments of the task');
  // A finished task: a grey line, faded in its place
  await local(B, "const t = st.tasks.find(t => t.id === 'login'); t.completed = true; t.updatedAt = Date.now();");
  ok(await until(async () => /Dev finished Login/.test(await A.innerText('.chat-list')) && await A.locator('.cb.done').count() === 1), 'who finished what');
  // A photo and words together
  await B.click('.chat-type [data-do=attach]');
  const [fc] = await Promise.all([B.waitForEvent('filechooser'), B.locator('#pick-backdrop .pick-item').first().click()]);
  const png = await B.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 450; const g = c.getContext('2d'); g.fillStyle = '#dfe6ee'; g.fillRect(0, 0, 600, 450); g.fillStyle = '#dc2626'; g.font = '40px sans-serif'; g.fillText('Something went wrong', 90, 230); return c.toDataURL('image/png').split(',')[1]; });
  await fc.setFiles({ name: 'screen.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  ok(await until(() => B.locator('.chat-msg.me .chat-pic').count()), 'the photo shows in the chat');
  await say(B, 'Look at this screen');
  ok(await until(async () => await A.locator('.chat-msg', { hasText: 'Look at this screen' }).locator('.chat-pic').count() === 1), 'photo and words in one bubble');
  await wait(800);
  await shot(A, 't180-team-chat');
  await A.click('.chat-msg .chat-pic'); ok(await until(() => A.isVisible('#photos-backdrop.open')), 'tap: the photo opens');
  await A.keyboard.press('Escape'); await wait(300);
  if (await A.locator('#photos-backdrop.open').count()) await A.click('#photos-backdrop [aria-label="Close"]');
  // It becomes a task, the photo goes with it
  await menu(A, 'Look at this screen'); await shot(A, 't180-team-hold'); await pick(A, 'msg-task');
  ok(await until(() => st(B, "st.tasks.some(t => t.title === 'Look at this screen' && t.parentId === 'pay' && (t.files || []).length === 1)")), 'the other person has the task, with the photo');
  ok(await until(() => st(B, "!(st.tasks.find(t => t.id === 'pay').files || []).length")), 'the photo is no longer on the parent');
  ok(await until(async () => await B.locator('.cb', { hasText: 'Look at this screen' }).locator('.chat-pic').count() === 1 && await B.locator('.chat-msg', { hasText: 'Look at this' }).count() === 0), 'a task instead of the message, on both screens');
  ok(/From Dev's message/.test(await A.innerText('.chat-list')), 'whose message it was');
  await shot(A, 't180-team-made');
  // Who may delete
  await menu(B, 'Good, test it once');
  ok(await B.locator('#msg-copy').count() === 1 && !(await B.isVisible('#msg-delete')), "a member can't delete someone else's message");
  await B.click('#pick-backdrop [aria-label="Close"]');
  await menu(A, 'OTP is failing'); await pick(A, 'msg-delete'); await pick(A, 'msg-delete-yes');
  ok(await until(() => B.evaluate(() => !/OTP is failing on some phones/.test(document.querySelector('.chat-list').innerText))), 'the owner can delete any');
  // A new task from the typing bar
  await A.click('[data-do=kind]'); await A.click('[data-box=who]'); await wait(150);
  await shot(A, 't180-team-who');
  await A.keyboard.press('Escape');
  if (await A.locator('#pick-backdrop.open').count()) await A.click('#pick-backdrop [aria-label="Close"]');
  await shot(A, 't180-team-new');
  await say(A, 'Refund screen');
  ok(await until(() => B.locator('.cb', { hasText: 'Refund screen' }).count()), 'a new task arrives');
  // The list: last line, back
  await B.click('[data-do=back]'); await B.click('.ch-it >> text=Website'); await say(B, 'Banner is live');
  await A.click('[data-do=back]');
  ok(await until(async () => /Website[\s\S]*Dev: Banner is live/.test(await A.locator('.ch-it').first().innerText())), 'the newest chat moves to the top, with the last message');
  await shot(A, 't180-team-home');
  // A long message keeps all its words
  await A.click('.ch-it >> nth=0'); const long = 'word '.repeat(80).trim(); await say(A, long); await wait(500);
  await menu(A, 'word word'); await pick(A, 'msg-task');
  ok(await st(A, "st.tasks.some(t => /^word .*…$/.test(t.title) && t.title.length < 130 && t.description.length === 399)"), 'a long message: short name, everything in the description');
  // A locked task: new ones go into Random, the message says so
  await A.click('[data-do=back]'); await A.click('.ch-it >> text=Payments app'); await A.click('[data-do=more]'); await pick(A, 'chat-o-lock');
  await menu(A, 'Good, test it once'); await pick(A, 'msg-task');
  ok(await until(async () => /Now a task ›/.test(await A.innerText('.chat-list')) && await st(A, "st.tasks.some(t => t.title === 'Random' && t.parentId === 'pay')")), 'locked: into Random, the message stays with a way to it');
  // Back to Classic for everyone
  await A.click('[data-do=back]'); await choose(A, 'classic'); await pick(A, 'look-team');
  ok(await until(async () => await look(B) === 'classic' && !(await B.isVisible('#chat-page'))), 'Classic for everyone again, even inside a chat');
  ok(await B.locator('.focused-root-card').count() === 1, 'and they are still in the same task');
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
