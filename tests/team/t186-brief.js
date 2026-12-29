// The AI also writes the whole work as a brief into the description: ready to copy to an AI. What someone wrote is never lost.
const { chromium } = require('playwright');
const path = require('path');
const { own, ok, wait, until, local, twoPeople, shot, done } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const { w, ai, serve, S: Step } = await require('./video-server')();
  const B1 = { goal: 'Make the timer easier to use.', background: 'People forget that it runs.', todo: ['1. Add a pause button next to Stop.', 'Show the time left in the header.', 'Play a sound at the end.'], keep: ['Do not change the colours'], done: ['The timer can be paused'], ask: [] };
  ok(w.briefOf(JSON.stringify({ steps: [], brief: B1 })) === 'Goal\nMake the timer easier to use.\n\nBackground\nPeople forget that it runs.\n\nWhat to do\n1. Add a pause button next to Stop.\n2. Show the time left in the header.\n3. Play a sound at the end.\n\nKeep in mind\n- Do not change the colours\n\nDone when\n- The timer can be paused', 'as text; empty parts are left out');
  ok(w.briefOf('{"steps":[]') === '' && w.briefOf('{"steps":[],"brief":{"todo":[],"goal":""}}') === '' && w.soFar('{"title":"x","steps":[{"step":"a"}],"brief":{"goal":"b') === '{"title":"x","steps":[{"step":"a"}]}', 'unfinished or empty: none, and the steps still show');
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser);
  await A.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  for (const p of [A, B]) { await p.context().route(/\/api\/(video|file)/, serve); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  await wait(400);
  const open = async (title) => { await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); document.querySelector('.fab-add').click(); }); await wait(350); if (title) await A.fill('#task-title-input', title); };
  const pick = async (click) => { const c = A.waitForEvent('filechooser'); await click(); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: /Screen recording|Replace/ }).tap(); await (await c).setFiles(own(MP4)); };
  const attach = async () => { await until(() => A.locator('#sheet-attach-chip').count()); await pick(() => A.tap('#sheet-attach-chip')); };
  const desc = (p, t) => p.evaluate((t) => (window.TreeFlowApp.getState().tasks.find(x => x.title === t) || {}).description || '', t), go = async (p, t) => { await p.evaluate((t) => { const s = window.TreeFlowApp.getState(), x = s.tasks.find(y => y.title === t); s.focusedTaskId = x.id; window.TreeFlowApp.render(); }, t); await wait(300); };
  const card = () => A.locator('#sheet-files .video-card').innerText().catch(() => '');
  // Ready before Create, with words of my own
  ai.brief = B1; await open('Timer'); await A.fill('#task-desc-input', 'My own note'); await attach();
  ok(await until(async () => /everything you explained is in the description/.test(await card()), 9000), 'says what will happen');
  const D = '#task-desc-input', val = () => A.inputValue(D), high = () => A.$eval(D, e => e.clientHeight);
  ok(/^My own note\n\nGoal\nMake the timer[\s\S]*paused$/.test(await val()), 'in the box before Create, below my own words'); ok(await high() < 90, 'a few lines: ' + await high()); await shot(A, 't186-box'); await A.tap(D); await wait(150); ok(await high() > 120, 'a tap shows more'); await A.evaluate(() => document.activeElement.blur());
  await A.tap('#sheet-files .video-x'); await wait(250); ok(await val() === 'My own note' && await A.getAttribute(D, 'placeholder') === 'Add description', 'without the recording: only my own words'); await attach(); await until(async () => /Goal/.test(await val()), 9000);
  await A.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(350); await open(); ok((await val()).split('Goal').length === 2, 'closed and opened: there once');
  await A.tap('#btn-save-task'); await wait(500);
  let d = await desc(A, 'Timer'); ok(/^My own note\n\nGoal\nMake the timer[\s\S]*paused$/.test(d), 'below my own note: ' + d.slice(0, 40)); ok(await until(async () => await desc(B, 'Timer') === d), 'the team has it');
  await go(A, 'Timer'); const box = '.focused-root-card .brief-box ', h = () => A.$eval(box + '.focused-root-desc', e => e.clientHeight);
  ok(/Written from the recording/.test(await A.innerText(box)) && await A.isVisible(box + '.brief-more') && await h() < 70, 'on the card: three lines'); await shot(A, 't186-card');
  await A.tap(box + '.brief-more'); await wait(100); ok(await h() > 200 && /Show less/.test(await A.innerText(box)), 'Show more'); await shot(A, 't186-open');
  await A.tap(box + '.brief-copy'); await wait(200); ok((await A.evaluate(() => navigator.clipboard.readText())).startsWith('Timer\n\n' + d), 'Copy for AI: the name and all of it'); ok(/Copied/.test(await A.textContent('#toast')), 'says so');
  // Written again: a new one takes the place of the old one, unless someone changed it
  const again = async (goal) => { ai.brief = { ...B1, goal }; const n = ai.calls.length; await A.evaluate(() => document.querySelector('.focused-root-card .video-more').click()); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Write the steps again' }).tap(); await until(() => ai.calls.length > n, 6000); await until(() => A.isVisible('.focused-root-card .video-check'), 9000); await until(async () => /steps? found/.test(await A.innerText('.focused-root-card .video-line'))); await A.tap('.focused-root-card .video-check'); await wait(300); await A.tap('#steps-backdrop .steps-yes'); await wait(400); return desc(A, 'Timer'); };
  await until(async () => A.evaluate(() => !(window.TreeFlowApp.getState().tasks.find(t => t.title === 'Timer').video || {}).up), 15000);
  d = await again('Second try.'); ok(/^My own note\n\nGoal\nSecond try\./.test(d) && !/easier/.test(d), 'a new one replaces the old one');
  await A.tap('#focused-root-edit-btn'); await wait(350); await A.fill('#task-desc-input', d + '\nOne more thing'); await A.tap('#btn-save-task'); await wait(400);
  d = await again('Third try.'); ok(/Second try[\s\S]*One more thing\n\nGoal\nThird try/.test(d), 'changed by hand: it stays, the new one goes below');
  // Created first, unclear at first: the better one comes after the look at the screen
  await A.click('#btn-focus-back'); ai.answer = [Step('Change this colour to green', '0:03', true, false, 'isko green karo'), Step('Play a sound', '0:06')]; ai.brief = { ...B1, goal: 'Make a button green.', ask: ['Which button?'] };
  ai.look = [{ n: 1, step: 'Change the Start button to green', clear: true, unclear: '' }]; ai.lookBrief = { ...B1, goal: 'Make the Start button green.' };
  let free; ai.hold = new Promise(r => { free = r; }); await open('Colours'); await attach(); await until(async () => /Listening/.test(await card())); await wait(300); await A.tap('#btn-save-task'); await wait(500); ok(await desc(A, 'Colours') === '', 'not there yet'); free(); ai.hold = null;
  ok(await until(async () => /Make the Start button green/.test(await desc(B, 'Colours')), 15000) && !/Ask first|Make a button/.test(await desc(B, 'Colours')), 'the corrected one, once');
  const look = ai.calls.filter(c => /:generateContent/.test(c.u)).pop(); ok(/Which button\?/.test(JSON.stringify(look.parts)) && look.body.generationConfig.responseSchema.required.includes('brief'), 'the look got the first one to correct');
  // Changed or removed in the box: it stays that way
  ai.look = ai.lookBrief = null; ai.brief = B1; ai.answer = [Step('One', '0:01'), Step('Two', '0:02')]; await open('Mine'); await attach(); await until(async () => /Goal/.test(await val()), 9000); await A.fill(D, 'Only this'); await A.tap('#btn-save-task'); await wait(2500); ok(await desc(A, 'Mine') === 'Only this', 'changed: ' + await desc(A, 'Mine'));
  await open('Gone'); await attach(); await until(async () => /Goal/.test(await val()), 9000); await A.fill(D, ''); await A.tap('#btn-save-task'); await wait(2500); ok(await desc(A, 'Gone') === '', 'removed: stays empty');
  // None from the AI: nothing changes
  ai.brief = ai.look = ai.lookBrief = null; ai.answer = [Step('One', '0:01'), Step('Two', '0:02')]; await open('Plain'); await attach(); await until(async () => /2 steps found/.test(await card()), 9000); await A.tap('#btn-save-task'); await wait(600); ok(await desc(A, 'Plain') === '', 'no brief: no description');
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
