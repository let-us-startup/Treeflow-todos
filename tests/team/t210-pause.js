// ⏸ while speaking, in the task box and in the comment box: one recording, without the time in between.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const { ai, serve } = await require('./video-server')();
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), { A, B } = await twoPeople(browser);
  await A.context().route(/\/api\/(video|file|cost|voice)/, serve); await A.context().grantPermissions(['microphone']); await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000);
  await local(A, `const n = Date.now(); st.tasks.push({ id: 'Pay', title: 'Pay', description: '', parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n });`);
  // how long the sound sent to the AI really is
  const length = async () => { const d = ai.calls.filter(c => c.parts && c.parts[0].inlineData).pop().parts[0].inlineData; return A.evaluate(async ({ data, mimeType }) => { const c = new AudioContext(), b = await c.decodeAudioData(await (await fetch(`data:${mimeType};base64,${data}`)).arrayBuffer()); c.close(); return b.duration; }, d); };
  const secs = async (at) => { const [m, s] = (await A.innerText(at + ' .v-time')).split(':').map(Number); return m * 60 + s; };
  const fits = (at) => A.evaluate((at) => { const bar = document.querySelector(at), r = bar.getBoundingClientRect(), two = bar.querySelector('.v-ways'), k = [...bar.children].filter(x => x !== two).map(e => e.getBoundingClientRect()).filter(x => x.width); return r.height <= (two ? 112 : 62) && k.every((x, i) => x.right <= r.right + 1 && x.left >= r.left && (!i || x.left >= k[i - 1].right - 1)); }, at);
  const P = '#comments-page .voice-bar';
  const whole = async (bar, mic, name, filled) => {
    await until(() => A.isVisible(mic)); await A.locator(mic).tap(); await A.waitForSelector(bar + ' .v-pause'); await wait(1300); ok(await fits(bar), name + ': the pause button fits'); await shot(A, `t210-${name}-rec`);
    await A.locator(bar + ' .v-pause').tap(); const at = await secs(bar); ok(/Paused/.test(await A.innerText(bar)) && await A.getAttribute(bar + ' .v-pause', 'aria-label') === 'Go on speaking' && await fits(bar), 'paused: ' + (await A.innerText(bar)).replace(/\s+/g, ' ')); await shot(A, `t210-${name}-paused`);
    await wait(3000); ok(await secs(bar) === at, 'the time stands still');
    await A.locator(bar + ' .v-pause').tap(); ok(!/Paused/.test(await A.innerText(bar)) && await A.getAttribute(bar + ' .v-pause', 'aria-label') === 'Pause', 'on again'); await wait(1300); const end = await secs(bar); ok(end > at && end <= at + 2, `the time goes on from there: ${at}, ${end}`);
    ok(await until(() => A.$$eval(bar + ' .v-level i', l => l.some(x => parseFloat(x.style.transform.slice(7)) > 0.1)), 5000), 'the bars move again');
    await A.locator(bar + ' .v-done').tap(); ok(await until(filled), 'written'); const len = await length(); ok(len > 1.8 && len < 5, 'both parts are in the sound, the pause is not: ' + len.toFixed(1) + ' s');
  };
  // ---- the task box
  ai.voice = { title: 'Call the bank', brief: { todo: [] }, subtasks: [], who: [], due: '', minutes: 0 };
  await A.evaluate(() => document.querySelector('.fab-add').click()); await wait(400); await whole('#voice-bar', '#btn-voice', 'task', async () => await A.inputValue('#task-title-input') === 'Call the bank');
  // Done and Cancel while paused, and closed while paused
  await A.fill('#task-title-input', ''); await A.tap('#btn-voice'); await A.waitForSelector('#voice-bar .v-pause'); await wait(1200); await A.tap('#voice-bar .v-pause'); await wait(300); await A.tap('#voice-bar .v-done'); ok(await until(async () => await A.inputValue('#task-title-input') === 'Call the bank'), 'Done while paused');
  await A.tap('#btn-voice'); await A.waitForSelector('#voice-bar .v-pause'); await wait(1000); await A.tap('#voice-bar .v-pause'); await A.tap('#voice-bar .v-cancel'); ok(!(await A.isVisible('#voice-bar')) && await A.isVisible('#btn-voice'), 'Cancel while paused');
  await A.fill('#task-title-input', ''); await A.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(400);
  // ---- the comment box, also on a small phone
  ai.comment = 'Please check the bill.'; const open = () => A.evaluate(() => window.TreeFlowApp.team.openComments('Pay')); await open(); await whole(P, '#comments-page .talk-mic', 'comment', async () => await A.inputValue('#comments-page textarea') === 'Please check the bill.');
  await A.fill('#comments-page textarea', ''); await A.setViewportSize({ width: 360, height: 640 }); await A.locator('#comments-page .talk-mic').tap(); await A.waitForSelector(P + ' .v-pause'); await wait(1200); ok(await fits(P), 'fits on a small phone'); await A.locator(P + ' .v-pause').tap(); ok(await fits(P), 'also paused'); await shot(A, 't210-small');
  await A.click('#comments-page .cp-head .btn'); await wait(500); await open(); ok(await until(async () => /Your recording · 0:0\d/.test(await A.innerText(P))), 'closed while paused: kept'); await A.locator(P + ' .v-again').tap(); ok(await until(async () => await A.inputValue('#comments-page textarea') === 'Please check the bill.'), 'and used');
  await A.setViewportSize({ width: 1200, height: 800 }); await A.locator('#comments-page .talk-mic').click(); await A.waitForSelector(P + ' .v-pause'); await A.locator(P + ' .v-pause').click(); await shot(A, 't210-wide'); ok(await fits(P), 'and on a computer');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
