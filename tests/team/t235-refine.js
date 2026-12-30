// "✨ Refine with AI": a typed title and description become a clear task, like the ones from voice (worker/voice.js, /api/refine).
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const { w, ai, ctl, serve, log } = await require('./video-server')();
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), { A, B } = await twoPeople(browser);
  for (const P of [A, B]) { await P.context().route(/\/api\/(video|file|cost|voice|subtasks|refine)/, serve); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  for (const P of [A, B]) await P.context().route(/\/api\/preview/, r => r.fulfill({ json: {} }));
  const T = '#task-title-input', D = '#task-desc-input', R = '#btn-refine', N = '#voice-note', asked = () => log.filter(x => x === 'POST /api/refine').length;
  const open = async (p = A) => { await p.evaluate(() => document.querySelector('.fab-add').click()); await wait(400); }, shut = async (p = A) => { await p.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(400); };
  const toast = () => A.innerText('#toast'), sent = () => JSON.parse(ai.calls.filter(c => c.parts && /Write the task again/.test(c.parts[0].text)).pop().parts[1].text), way = (t) => A.locator(N + ' .seg button', { hasText: t }).tap(), idle = () => until(async () => /Refine with AI/.test(await A.innerText(R)));
  const hold = () => { let go; ai.hold = new Promise(r => { go = r; }); return () => { go(); ai.hold = null; }; };
  // ---- only a title
  await open(); await until(() => A.isVisible('#btn-voice')); ok(!(await A.isVisible(R)), 'nothing typed: no button');
  await A.fill(T, 'pay button not work'); ok(await A.isVisible(R), 'a title is enough'); await wait(200); await shot(A, 't235-button');
  const row = await A.evaluate(() => { const [a, b, c] = ['btn-name-to-sub', 'btn-refine', 'btn-voice'].map(x => document.getElementById(x).getBoundingClientRect()); return { ok: Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 3 && b.left >= a.right && c.left >= b.right && c.right <= innerWidth && c.top < b.bottom, a: a.width, b: b.width }; }); ok(row.ok, 'one line with the others, no extra height: ' + JSON.stringify(row));
  ai.refined = { title: 'Fix the Pay button.', brief: { todo: ['Repair the Pay button, which does not work.'], background: '', keep: [], ask: ['Which page is it on?'] } };
  let go = hold(); await A.tap(R); ok(await until(async () => /Refining… Stop/.test(await A.innerText(R))) && await A.$eval(T, e => e.readOnly) && !(await A.isVisible('#btn-make-subs')), 'it says so'); await shot(A, 't235-busy');
  await A.click('#btn-save-task'); ok(/Still refining/.test(await toast()) && await A.isVisible(T), 'Create waits'); go();
  ok(await until(async () => await A.inputValue(T) === 'Fix the Pay button') && sent().title === 'pay button not work', 'the title');
  const d1 = await A.inputValue(D); ok(/^What to do\n1\. Repair the Pay button, which does not work\. \[⚠️ REFERENCE NEEDED: paste from Inspector\]\n\nAsk first\n- Which page is it on\?\n\n\(Before you start/.test(d1), 'the description like a voice task: ' + d1);
  ok(/Refined by AI/.test(await A.innerText(N)) && !(await A.$eval(T, e => e.readOnly)), 'it says who wrote it'); await wait(200); await shot(A, 't235-done');
  // ---- back to your own words, and again to the AI's with a change
  await A.fill(T, 'Fix the Pay button now'); await way('My text'); ok(await A.inputValue(T) === 'pay button not work' && await A.inputValue(D) === '', 'My text: as typed'); await way("AI's text"); ok(await A.inputValue(T) === 'Fix the Pay button now' && await A.inputValue(D) === d1, "AI's text, with the change");
  await A.tap('#btn-save-task'); await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Fix the Pay button now' && /REFERENCE NEEDED/.test(t.description)))); ok(true, 'created with it, for everyone');
  // ---- a task that exists, with a link and a reference that was pasted: they come back unchanged
  const code = 'TreeFlow element: button#btn-save-task\nFile: public/index.html\nHTML: line 5\nHTML snippet:\n<button id="btn-save-task">Create  Task</button>', link = 'https://x.dev/a?b=[1&c=d_e';
  await A.evaluate(() => [...document.querySelectorAll('.task-row')].find(r => /Fix the Pay/.test(r.textContent)).querySelector('[title^="Edit"]').click()); await wait(400); ok(await A.isVisible(R), 'in the Edit box too');
  await A.fill(D, `see ${link}.\n1. repair it [⚠️ REFERENCE NEEDED: paste from Inspector]\n${code}\nask Ravi`);
  ai.refined = { title: 'Fix Pay', brief: { todo: ['Repair it, see [[KEEP-1]].', 'Change this button: [[KEEP-2]]', 'Ask Ravi.'], background: '', keep: [], ask: [] } }; await A.tap(R); await until(async () => await A.inputValue(T) === 'Fix Pay');
  const s = sent().description, d2 = await A.inputValue(D); ok(!/btn-save-task|x\.dev|REFERENCE NEEDED/.test(s) && /ask Ravi/.test(s), 'the AI sees marks: ' + s); ok(d2.includes(`see ${link}. [⚠️`) && d2.includes(`2. Change this button:\n${code}\n3. Ask Ravi. [⚠️`), 'both unchanged, in their place: ' + d2); await shot(A, 't235-edit');
  await A.tap('#btn-save-task'); await wait(500); ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Fix Pay'))), 'saved');
  // ---- stop, close, trouble, nothing in it: the typed words stay
  await open(); await A.fill(T, 'mine'); await A.fill(D, 'my words'); const same = async () => await A.inputValue(T) === 'mine' && await A.inputValue(D) === 'my words';
  go = hold(); await A.tap(R); await wait(200); await A.tap(R); go(); await wait(500); ok(await same() && await idle() && !(await A.$eval(D, e => e.readOnly)), 'Stop');
  go = hold(); await A.tap(R); await wait(200); await shut(); go(); await wait(400); await open(); ok(await same() && await idle() && !(await A.$eval(D, e => e.readOnly)), 'closed meanwhile');
  go = hold(); await A.tap(R); await wait(200); await A.tap('#btn-clear-title'); ok(await idle(), 'cleared meanwhile: it stops'); go(); await wait(400); ok(await A.inputValue(T) === '' && await A.inputValue(D) === 'my words', 'and nothing comes'); await A.fill(T, 'mine');
  ctl.down = true; await A.tap(R); ok(await until(async () => /Couldn't refine it/.test(await toast())) && await same(), await toast()); ctl.down = false;
  ai.refined = { title: '' }; await A.tap(R); ok(await until(async () => /found no work/.test(await toast())) && await same(), 'nothing in it'); ai.refined = { title: 'X', brief: { todo: [] } }; const n = asked(); await A.tap(R); await until(() => asked() > n); await wait(300); ok(await same(), 'no description came: nothing is lost');
  // ---- a subtask's details open while it writes
  await A.tap('#btn-add-subrow'); await A.fill('#sub-list .sub-input', 'Sub'); ai.refined = { title: 'Later', brief: { todo: ['Do it.'] } }; go = hold(); await A.tap(R); await wait(200); await A.locator('#sub-list .sub-more').first().tap(); await wait(400);
  const inside = await A.inputValue(T) === 'Sub' && !(await A.isVisible(R)) && !(await A.$eval(T, e => e.readOnly)); go(); await wait(500); ok(inside && await A.inputValue(T) === 'Sub', "a subtask's details are left alone"); await A.tap('#btn-save-task'); ok(await until(async () => await A.inputValue(T) === 'Later') && /Do it/.test(await A.inputValue(D)), 'it comes when they close');
  await A.fill(T, ''); await A.fill(D, ''); await shut();
  // ---- a task that was typed earlier, on its own page: the Edit box opens and writes, saved only with Save
  const C = '.focused-root-card .card-refine', go2 = async (t) => { await A.evaluate((t) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = s.tasks.find(x => x.title === t).id; window.TreeFlowApp.render(); }, t); await wait(300); }, now = () => A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'old').title);
  await local(A, `const n = Date.now(); st.tasks.push({ id: 'old', title: 'old one', description: 'Make the header smaller on phones. Also show the logo on the left side of the page, please.', parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n });`);
  await go2('old one'); ok(await A.locator(C).count() === 1, 'an older task has the button'); await shot(A, 't235-card');
  ai.refined = { title: 'Make the header smaller', brief: { todo: ['Make the header smaller.', 'Show the logo on the left.'] } }; await A.tap(C); ok(await until(async () => await A.inputValue(T) === 'Make the header smaller') && sent().title === 'old one' && await now() === 'old one', 'written in the Edit box, not saved yet'); await wait(200); await shot(A, 't235-card-edit');
  await A.tap('#btn-save-task'); ok(await until(async () => await now() === 'Make the header smaller') && await until(async () => await A.locator(C).count() === 0), 'saved; the button is gone'); await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); });
  // ---- the server's checks, cost, teammate, wide
  ok(!w.tidyRefined('nonsense', []) && /\n\nReferences\nhttps:\/\/a\.b\n\n\(Before/.test(w.tidyRefined('{"title":"T","brief":{"todo":["Go [[KEEP-9]]."]}}', ['https://a.b']).description) && !/KEEP/.test(w.tidyRefined('{"title":"T [[KEEP-1]]","brief":{"todo":["Go [[KEEP-9]]."]}}', []).description), 'a lost link is added at the end');
  const c = await A.evaluate(async () => (await fetch('/api/cost', { headers: { Authorization: 'Bearer ' + await window.TreeFlowApp.team.token() } })).json()), m = c.months.pop(); ok(m.refines >= 5 && m.refineAi > 0 && m.recordings === 0 && m.voices === 0, 'counted on its own: ' + JSON.stringify(m));
  await open(B); await B.fill(T, 'Something'); ok(await B.isVisible(R), 'teammates have it too'); await B.setViewportSize({ width: 360, height: 740 }); await wait(200); await shot(B, 't235-small'); ok(await B.evaluate(() => document.getElementById('btn-voice').getBoundingClientRect().right <= innerWidth), 'fits a small phone');
  await A.setViewportSize({ width: 1280, height: 800 }); await open(); await A.fill(T, 'Wide'); await wait(300); await shot(A, 't235-wide');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
