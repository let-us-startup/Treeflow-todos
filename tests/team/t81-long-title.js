// No limit on title or description: a very long title is created, synced and shown in 2 lines.
const { chromium } = require('playwright');
const { ok, wait, until, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const long = 'Plan the launch 🚀 ' + 'with every detail spelled out, '.repeat(60) + 'end.';
  const desc = 'Notes. '.repeat(3000);
  ok(long.length > 1500, 'title is ' + long.length + ' characters');
  await A.tap('#fab-add-task'); await wait(250);
  await A.fill('#task-title-input', long);
  await A.fill('#task-desc-input', desc);
  await A.tap('#btn-save-task'); await wait(400);
  if (await A.evaluate(() => document.getElementById('time-snackbar').classList.contains('show'))) await A.tap('#ts-dismiss');
  const onB = await until(() => B.evaluate((t) => window.TreeFlowApp.getState().tasks.find(x => x.title === t), long));
  ok(!!onB, 'the other device receives the full title');
  ok(onB && onB.description === desc.trim(), 'and the full description (' + desc.trim().length + ' characters)');
  ok(onB && !('titleMore' in onB), 'stored parts are joined back');
  await wait(1500);
  ok(await A.evaluate((t) => window.TreeFlowApp.getState().tasks.some(x => x.title === t), long), 'it stays on the creating device');
  const raw = await A.evaluate(async () => { const T = window.__tfTeam, f = T.fb; const s = await f.getDocs(f.collection(T.teamRef, 'tasks')); return s.docs.map(d => d.data()).map(d => [d.title.length, (d.titleMore || '').length]); });
  ok(raw.some(([a, m]) => a <= 500 && m > 0), 'stored within the rules\' title limit: ' + JSON.stringify(raw));
  // Two lines on the card
  const box = await B.evaluate((t) => { const b = [...document.querySelectorAll('#task-output .task-title-btn')].find(x => x.textContent === t); const lh = parseFloat(getComputedStyle(b).lineHeight) || 20; return { h: b.getBoundingClientRect().height, lh, full: b.scrollHeight }; }, long);
  ok(box.h <= box.lh * 2 + 2 && box.full > box.h * 3, 'card shows 2 lines of it: ' + JSON.stringify(box));
  // Editing it again keeps it whole
  await A.evaluate((t) => { const st = window.TreeFlowApp.getState(); st.tasks.find(x => x.title === t).title = t + ' Edited.'; window.__tfTeam.onLocalSave(); window.TreeFlowApp.render(); }, long);
  ok(await until(() => B.evaluate((t) => window.TreeFlowApp.getState().tasks.some(x => x.title === t), long + ' Edited.')), 'edits to a long title sync');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
