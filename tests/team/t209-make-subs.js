// Your voice writes only the title and the description. "✨ Make from description" makes the subtasks, from the description as it reads then (worker/voice.js, /api/subtasks).
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const { w, ai, ctl, serve, log } = await require('./video-server')();
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), { A, B } = await twoPeople(browser);
  for (const P of [A, B]) { await P.context().route(/\/api\/(video|file|cost|voice|subtasks)/, serve); await P.context().grantPermissions(['microphone']); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  const T = '#task-title-input', D = '#task-desc-input', M = '#btn-make-subs', asked = () => log.filter(x => x === 'POST /api/subtasks').length, last = () => ai.calls.filter(c => c.parts && /Make the list of subtasks/.test(c.parts[0].text)).pop().parts[1].text;
  const open = async (p = A) => { await p.evaluate(() => document.querySelector('.fab-add').click()); await wait(400); }, shut = async (p = A) => { await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(400); }, subs = () => A.$$eval('#sub-list .sub-input', l => l.map(x => x.value).join('|')), toast = () => A.innerText('#toast');
  const kids = (t) => A.evaluate((t) => { const s = window.TreeFlowApp.getState().tasks, x = s.find(y => y.title === t); return x ? s.filter(y => y.parentId === x.id).map(y => y.title).sort().join('|') : null; }, t);
  // ---- from the voice: no subtasks until asked
  ai.voice = { title: 'Fix the payment page', brief: { todo: ['Repair the Pay button.', 'Show an error when a card fails.'] }, subtasks: ['Never this'], who: [], due: '', minutes: 0 };
  await open(); ok(!(await A.isVisible(M)), 'no description: no button'); await until(() => A.isVisible('#btn-voice')); await A.tap('#btn-voice'); await A.waitForSelector('.v-done'); await wait(1200); await A.tap('.v-done');
  ok(await until(async () => await A.inputValue(T) === 'Fix the payment page') && /Repair the Pay button/.test(await A.inputValue(D)) && !(await subs()) && !asked(), 'the voice writes the title and the description, no subtasks'); ok(await A.isVisible(M) && /Make from description/.test(await A.innerText(M)), 'the button is there'); await wait(300);
  await A.locator(M).scrollIntoViewIfNeeded(); await shot(A, 't209-button');
  const fits = await A.evaluate(() => { const a = document.getElementById('btn-add-subrow').getBoundingClientRect(), b = document.getElementById('btn-make-subs').getBoundingClientRect(); return b.right <= innerWidth && Math.abs(a.top - b.top) < 2; }); ok(fits, 'beside Add subtask, inside the screen');
  // ---- the description as it reads now
  await A.fill(D, (await A.inputValue(D)).replace('Show an error when a card fails.', 'Add a Retry button.')); await A.tap('#btn-add-subrow'); await A.fill('#sub-list .sub-input', 'My own'); await A.tap('#btn-add-subrow');
  ai.subs = ['Repair the Pay button', 'Add a Retry button', 'my own', 'add a retry button']; let go; ai.hold = new Promise(r => { go = r; }); await A.tap(M); ok(await until(async () => /Making subtasks… Stop/.test(await A.innerText(M))), 'it says so'); await shot(A, 't209-busy');
  await A.click('#btn-save-task'); ok(/Still making the subtasks/.test(await toast()) && await kids('Fix the payment page') === null, 'Create waits'); go(); ai.hold = null;
  ok(await until(async () => await subs() === 'My own|Repair the Pay button|Add a Retry button'), 'made, below your own, nothing twice: ' + await subs()); ok(/2 subtasks added/.test(await toast()), await toast()); await shot(A, 't209-made');
  ok(/Retry button/.test(last()) && !/card fails/.test(last()) && /"have":\["My own"\]/.test(last()) && !/REFERENCE NEEDED/.test(last()), 'your edits count, our marks are left out: ' + last());
  await A.locator('#toast button').tap(); await wait(200); ok(await subs() === 'My own|', 'Undo: ' + await subs());
  // ---- again after another change: the untouched ones are replaced, yours stay
  await A.tap(M); await until(async () => /Retry/.test(await subs())); await A.locator('#sub-list .sub-input').nth(1).fill('Repair Pay today'); ai.subs = ['Write to the bank']; await A.fill(D, 'Write to the bank.'); await A.tap(M);
  ok(await until(async () => await subs() === 'My own|Repair Pay today|Write to the bank'), 'again: changed and typed ones stay: ' + await subs());
  await A.tap('#btn-save-task'); await wait(500); ok(await kids('Fix the payment page') === 'My own|Repair Pay today|Write to the bank', 'saved with the task: ' + await kids('Fix the payment page'));
  // ---- a task that exists: what it has is told; one thing is no list; stop, trouble
  await A.evaluate(() => [...document.querySelectorAll('.task-row')].find(r => r.querySelector('.task-title-btn').textContent.trim() === 'Fix the payment page').querySelector('[title^="Edit"]').click()); await wait(400); ai.subs = ['Call support']; await A.tap(M); ok(await until(async () => await subs() === 'Call support') && ['My own', 'Repair Pay today', 'Write to the bank'].every(x => last().includes(x)), 'in the Edit box: ' + last()); await A.tap('#btn-save-task'); await wait(500); ok(/Call support/.test(await kids('Fix the payment page')), 'saved there');
  await open(); await A.fill(T, 'One'); await A.fill(D, 'Just call.'); ai.subs = ['Just call']; await A.tap(M); ok(await until(async () => /No separate steps found/.test(await toast())) && !(await subs()), 'one thing: no subtasks');
  ctl.down = true; await A.tap(M); ok(await until(async () => /Couldn't make the subtasks/.test(await toast())) && /Make from description/.test(await A.innerText(M)), await toast()); ctl.down = false;
  ai.subs = ['X', 'Y']; ai.hold = new Promise(r => { go = r; }); await A.tap(M); await until(async () => /Stop/.test(await A.innerText(M))); await wait(200); await A.tap(M); go(); ai.hold = null; await wait(500); ok(!(await subs()) && /Make from/.test(await A.innerText(M)), 'Stop: nothing is added');
  ai.hold = new Promise(r => { go = r; }); await A.tap(M); await wait(200); await shut(); go(); ai.hold = null; await wait(400); await open(); ok(!(await subs()) && await A.inputValue(D) === 'Just call.' && /Make from/.test(await A.innerText(M)), 'closed meanwhile: nothing lost, nothing added'); await A.fill(D, ''); ok(!(await A.isVisible(M)), 'no description: gone'); await A.fill(T, ''); await shut();
  // ---- a task with a recording (more in t211-remake-subs.js)
  for (const P of [A, B]) await P.context().route(/\/api\/video/, r => r.fulfill({ json: { state: 'ready', title: 'Vid', steps: [{ text: 'Do this', at: 1 }, { text: 'Do that', at: 2 }] } }));
  await local(A, `const n = Date.now(); st.tasks.push({ id: 'vid', title: 'Vid', description: 'Do this and that.', video: { id: 'v1', dur: 5, size: 5, by: 'x', at: n }, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n }, { id: 'vid2', title: 'Vid2', description: 'Do this and that.', video: { id: 'v2', dur: 5, size: 5, by: 'x', at: n, added: 2 }, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n });`);
  for (const [t, yes] of [['Vid', true], ['Vid2', true]]) { await A.evaluate((t) => [...document.querySelectorAll('.task-row')].find(r => r.querySelector('.task-title-btn').textContent.trim() === t).querySelector('[title^="Edit"]').click(), t); await wait(400); ok(await A.isVisible(M) === yes, t + ': ' + 'a recording: the button is there'); await shut(); }
  // ---- cost, teammate, answers that aren't right
  const c = await A.evaluate(async () => (await fetch('/api/cost', { headers: { Authorization: 'Bearer ' + await window.TreeFlowApp.team.token() } })).json()), m = c.months.pop(); ok(m.lists >= 4 && m.listAi > 0 && m.voices === 1 && m.recordings === 0, 'counted on its own: ' + JSON.stringify(m));
  await open(B); await B.fill(D, 'Something'); ok(await B.isVisible(M), 'teammates have it too');
  ok(!w.tidySubs('nonsense', []).length && !w.tidySubs('{"subtasks":[{"text":"A"}]}', []).length && w.tidySubs('{"subtasks":[{"text":"a"},{"text":"B"}]}', ['A']).map(x => x.text).join() === 'B', 'broken answers are no harm');
  await A.setViewportSize({ width: 1280, height: 800 }); await open(); await A.fill(T, 'Wide'); await A.fill(D, 'One. Two.'); await wait(300); await shot(A, 't209-wide');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
