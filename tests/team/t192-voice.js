// 🎤 A task from your voice (worker/voice.js), and "Don't repeat" for the owner only on shared tasks.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const { ai, ctl, store, serve, log, w } = await require('./video-server')();
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), { A, B } = await twoPeople(browser);
  for (const P of [A, B]) { await P.context().route(/\/api\/(video|file|cost|voice)/, serve); await P.context().grantPermissions(['microphone']); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  await wait(600);
  const ub = await uidOf(B), ua = await uidOf(A), T = '#task-title-input', iso = (n) => A.evaluate((n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }, n);
  const open = async (p = A) => { await p.evaluate(() => document.querySelector('.fab-add').click()); await wait(350); }, shut = async (p = A) => { await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(400); };
  const speak = async (ms = 1300, p = A) => { await p.tap('#btn-voice'); await p.waitForSelector('.v-done'); await wait(ms); }, bar = (p = A) => p.innerText('#voice-bar').then(t => t.replace(/\s+/g, ' ').trim());
  const subs = (p = A) => p.$$eval('#sub-list .sub-input', l => l.map(x => x.value)), chips = (p = A) => p.innerText('#sheet-chips').then(t => t.replace(/\s+/g, ' ')), note = (p = A) => p.innerText('#voice-note'), voices = () => log.filter(x => x === 'POST /api/voice').length;
  const find = (t, p = A) => p.evaluate((t) => { const s = window.TreeFlowApp.getState().tasks, x = s.find(y => y.title === t); return x ? { ...x, kids: s.filter(y => y.parentId === x.id).map(y => y.title) } : null; }, t);
  const due = await iso(3);
  // ---- the whole way
  ai.voice = { title: 'Fix the payment page.', brief: { summary: ['Make the Pay button work on Android', 'Tell the waiting customers'], goal: 'People can pay on Android.', background: '', todo: ['Find out why the Pay button does nothing.'], keep: [], done: [], ask: [] }, subtasks: ['Check the button', 'Test on phone', 'check the button'], who: ['Dav'], due, minutes: 90 };
  const devName = await A.evaluate((u) => window.TreeFlowApp.team.members()[u].name, ub); ai.voice.who = [devName.split(' ')[0].toLowerCase()];
  await open(); ok(await until(() => A.isVisible('#btn-voice')), 'the microphone is beside the task name, also the first time the box opens'); await shot(A, 'voice-1');
  await speak(); ok(/^0:0\d Cancel Done$/.test(await bar()) && !(await A.isVisible('#btn-voice')), 'recording: ' + await bar());
  ok(await until(() => A.$$eval('.v-level i', l => l.some(x => parseFloat(x.style.transform.slice(7)) > 0.1)), 5000), 'the bars move with the voice'); await shot(A, 'voice-2');
  await A.fill(T, 'x'); await A.click('#btn-save-task'); ok(/Tap Done first/.test(await A.innerText('#toast')) && await A.evaluate(() => document.getElementById('task-sheet').classList.contains('open')), 'Create waits for the recording'); await A.fill(T, '');
  let go; ai.hold = new Promise(r => { go = r; }); await A.tap('.v-done'); ok(await until(async () => /Writing the task/.test(await bar())), 'writing'); await shot(A, 'voice-3'); await wait(300); go(); ai.hold = null;
  ok(await until(async () => await A.inputValue(T) === 'Fix the payment page'), 'title: ' + await A.inputValue(T)); await wait(200);
  ok(await A.inputValue('#task-desc-input') === 'Summary\n- Make the Pay button work on Android\n- Tell the waiting customers\n\nGoal\nPeople can pay on Android.\n\nWhat to do\n1. Find out why the Pay button does nothing.' && (await subs()).join('|') === 'Check the button|Test on phone' && !(await A.isVisible('#voice-bar')), 'description and subtasks');
  ok((await chips()).includes(devName.split(' ')[0]) && /1h 30m/.test(await chips()), 'who, due, time: ' + await chips()); ok(/Written from your voice/.test(await note()), await note()); await shot(A, 'voice-4');
  const call = ai.calls.filter(c => c.parts && c.parts[0].inlineData).pop(); ok(/^audio\/(ogg|wav)$/.test(call.parts[0].inlineData.mimeType) && call.parts[0].inlineData.data.length > 1000 && call.parts[1].text.includes('today is ') && call.parts[1].text.includes(due), 'the sound and the calendar go to the AI: ' + call.parts[0].inlineData.mimeType);
  ok(!JSON.stringify(call.body).includes('@') && !call.parts[1].text.includes(devName), 'no names or emails of the team are sent');
  await A.tap('#btn-save-task'); await wait(500); let t = await find('Fix the payment page'); ok(t && t.assigneeUid === ub && t.dueDate === due && t.estimateMin === 90 && t.kids.length === 2, 'created: ' + JSON.stringify(t && [t.dueDate, t.estimateMin, t.kids]));
  ok(await until(() => find('Fix the payment page', B)), 'the teammate has it'); ok([...store.keys()].every(k => /cost-/.test(k) || /^keys\//.test(k)), 'nothing of the recording is stored: ' + [...store.keys()]);
  // ---- typed words stay; people who aren't found; nothing said about due or time
  ai.voice = { title: 'Something else', brief: { goal: 'More details.' }, subtasks: ['One', 'Two'], who: ['Zebediah'], due: '', minutes: 0 };
  await open(); await A.fill(T, 'My own name'); await A.fill('#task-desc-input', 'My words'); ok(await A.isVisible('.name-tools #btn-voice'), 'with a name typed it sits under it'); await shot(A, 'voice-5');
  await speak(); await A.tap('.v-done'); ok(await until(async () => /Zebediah/.test(await note())), await note()); ok(await A.inputValue(T) === 'My own name' && await A.inputValue('#task-desc-input') === 'My words\n\nGoal\nMore details.' && (await subs()).join() === 'One,Two', 'what was typed stays');
  await A.evaluate(() => document.getElementById('btn-draft-discard') && document.getElementById('btn-draft-discard').click()); await A.fill(T, ''); await A.fill('#task-desc-input', ''); await A.$$eval('#sub-list [data-act="del"]', l => l.forEach(b => b.click()));
  // ---- cancel, trouble, nothing heard
  const n = voices(); await speak(); await A.tap('.v-cancel'); await wait(500); ok(voices() === n && await A.isVisible('#btn-voice') && !(await A.isVisible('#voice-bar')), 'Cancel: nothing is sent');
  ctl.down = true; await speak(); await A.tap('.v-done'); ok(await until(async () => /Couldn't write the task/.test(await bar())), 'no internet: ' + await bar()); await shot(A, 'voice-6'); ctl.down = false;
  ai.voice = { title: 'Call the bank', brief: { summary: [], goal: '', todo: [] }, subtasks: ['Only one'], who: ['me'], due: '2020-01-01', minutes: -5 }; await A.tap('.v-again'); ok(await until(async () => await A.inputValue(T) === 'Call the bank') && !(await subs()).filter(Boolean).length, 'Try again uses the same recording; one step is no list');
  await A.tap('#btn-save-task'); await wait(500); t = await find('Call the bank'); ok(t && t.assigneeUid === ua && !t.dueDate && !t.estimateMin, 'a day in the past is not taken; "me" is the speaker');
  ai.voice = { title: '' }; await open(); await speak(); await A.tap('.v-done'); ok(await until(async () => /No task heard/.test(await bar())), await bar()); await A.tap('#voice-bar .v-cancel');
  // ---- closed while speaking: it waits
  ai.voice = { title: 'Kept one', brief: { summary: [], goal: '', todo: [] }, subtasks: [], who: [], due: '', minutes: 0 }; await speak(); await shut(); await wait(600); const m = voices(); await open(); ok(/Your recording · 0:0\d/.test(await bar()) && voices() === m, 'closed while speaking: kept, not sent: ' + await bar()); await shot(A, 'voice-7');
  await A.tap('.v-again'); ok(await until(async () => await A.inputValue(T) === 'Kept one'), 'Use it');
  // closed while it's being written: it is there next time
  await A.fill(T, ''); ai.hold = new Promise(r => { go = r; }); await speak(); await A.tap('.v-done'); await until(async () => /Writing/.test(await bar())); await shut(); go(); ai.hold = null; await wait(700); await open(); ok(await until(async () => await A.inputValue(T) === 'Kept one'), 'closed while writing: filled in when it opens again'); await A.tap('#btn-save-task'); await wait(400);
  // ---- not where it doesn't belong
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(), x = s.tasks.find(t => t.title === 'Kept one'); s.focusedTaskId = null; window.TreeFlowApp.render(); });
  await open(B); ok(await until(() => B.isVisible('#btn-voice')), 'teammates have it too'); await shut(B);
  // names
  const T2 = w.tidyTask; ok(T2('nonsense', '2026-01-01') === null && T2(JSON.stringify({ title: 'A', due: '2026-13-45', who: 'x', subtasks: null }), '2026-01-01').due === '', 'broken answers are no harm');
  // ---- the cost page
  await A.click('#btn-more'); await A.click('#more-menu [data-team="settings"]'); await until(async () => /this month/.test(await A.innerText('.cost-line'))); await A.click('.cost-line'); ok(await until(async () => /voice tasks · about ₹0\.\d+ each/.test(await A.innerText('#cost-modal'))), (await A.innerText('#cost-modal')).replace(/\s+/g, ' ').slice(0, 260)); await A.click('#cost-modal [aria-label="Close"]'); await A.click('#team-settings-modal [aria-label="Close"]');
  // ---- "Don't repeat": the owner only, on a shared repeating task
  await local(A, `const n = Date.now(), N = (o) => Object.assign({ parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n, dueDate: a.d, repeatDays: [1, 2] }, o); st.tasks = [N({ id: 'sh', title: 'Shared', assigneeUid: a.ua, assigneeUids: [a.ua, a.ub] }), N({ id: 'own', title: 'Mine', assigneeUid: a.ub })];`, { d: due, ua, ub });
  await until(async () => await find('Shared', B) && await find('Mine', B)); const days = (id, p = B) => p.evaluate((id) => (window.TreeFlowApp.getState().tasks.find(t => t.id === id).repeatDays || []).join(), id);
  const card = async (id, p) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; s.personFilter = null; document.getElementById('mode-plan').click(); window.TreeFlowApp.render(); }, id); await wait(250); await p.locator('#task-output .task-row[data-task-id="' + id + '"] [data-quick="due"]').first().click(); await p.waitForSelector('#dates-backdrop.open .dp-picks'); await wait(200); };
  ok(await until(() => B.evaluate(() => { const t = window.TreeFlowApp.getState().tasks.find(x => x.id === 'sh'); return !!t; })), 'ready');
  const lock = async (p, id) => { const off = p.locator('#dates-backdrop .dp-repeat-off'); return [await off.isDisabled(), await off.innerText()].join(' '); }, close = (p) => p.click('#dates-backdrop [aria-label="Close"]');
  await card('sh', B); ok(await lock(B) === "true Don't repeat 🔒" && /Only the owner can stop it/.test(await B.innerText('#dates-backdrop')), 'locked for the teammate: ' + await lock(B)); await shot(B, 'voice-8');
  await B.click('#dates-backdrop .repeat-day[data-day="1"]'); await wait(200); await B.click('#dates-backdrop .repeat-day[data-day="2"]'); await wait(200); ok(await days('sh') === '2' && /Only the owner can stop/.test(await B.innerText('#toast')), 'days can change, but the last one stays: ' + await days('sh')); await close(B);
  await card('own', B); ok(await lock(B) === "false Don't repeat", 'their own task: free'); await B.click('#dates-backdrop .dp-repeat-off'); await wait(250); ok(await days('own') === '', 'stopped'); if (await B.isVisible('#dates-backdrop.open')) await close(B);
  await card('sh', A); ok(await lock(A) === "false Don't repeat", 'free for the owner'); await close(A);
  // the same lock in the task's own box
  await B.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = 'sh'; window.TreeFlowApp.render(); document.getElementById('focused-root-edit-btn').click(); }); await wait(400);
  ok(await B.isVisible('#btn-voice'), 'the microphone is on a task that exists too'); await B.locator('#sheet-chips .prop-boxes > *', { hasText: /DUE/i }).first().click(); await B.waitForSelector('#dates-backdrop.open'); ok(await lock(B) === "true Don't repeat 🔒", 'locked there too'); await close(B); await shut(B);
  await done(A, B);
})();
