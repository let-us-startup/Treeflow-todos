// "New file" under a file that no other task has. Not under one that is there already, or that might be (added before fingerprints).
const { chromium } = require('playwright');
const path = require('path');
const { own, ok, wait, until, local, twoPeople, shot, done } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const { ai, serve, S: Step } = await require('./video-server')();
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser);
  for (const P of [A, B]) { await P.context().route(/\/api\/(video|file)/, serve); await P.reload(); await until(() => P.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  const pic = async (n) => ({ name: `p${n}.png`, mimeType: 'image/png', buffer: Buffer.from(await A.evaluate((n) => { const c = document.createElement('canvas'); c.width = 300; c.height = 500; const g = c.getContext('2d'); g.fillStyle = `hsl(${n * 70},70%,45%)`; g.fillRect(0, 0, 300, 500); return c.toDataURL('image/png').split(',')[1]; }, n), 'base64') });
  const P1 = await pic(1), P2 = await pic(2), P3 = await pic(3), REC = own(MP4), pdf = (name, s) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF ' + s) }), PDF = pdf('a very long name of a plan for the payment page of the shop.pdf', 'plan');
  const task = (t) => A.evaluate((t) => window.TreeFlowApp.getState().tasks.find(y => y.title === t) || null, t);
  const news = () => A.locator('#sheet-files .new-file').count(), toast = () => A.locator('#toast').innerText();
  const open = async (title) => { await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); document.querySelector('.fab-add').click(); }); await wait(350); await A.fill('#task-title-input', title); };
  const choose = async (chip, what, f) => { await until(() => A.locator(chip).count()); const c = A.waitForEvent('filechooser'); await A.locator(chip).tap(); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: what }).tap(); await (await c).setFiles(f); };
  const attach = (what, f) => choose('#sheet-attach-chip', what, f);
  const save = async (t) => { await A.tap('#btn-save-task'); return until(async () => { const x = await task(t); return x && (x.files || []).every(f => f.fp && !f.up) && (!x.video || !x.video.up); }, 15000); };
  ai.answer = [Step('Do this', '00:02'), Step('Do that', '00:05')]; ai.title = 'From the recording';
  // ---- the Add Task box: photos, a file, a recording
  await open('First'); await attach('Photo or file', [P1, PDF]); ok(await until(async () => await news() === 2), 'a new photo and a new file say so: ' + await news());
  await attach('Screen recording', REC); ok(await until(async () => await news() === 3 && /2 steps found/.test(await A.locator('#sheet-files .video-card').innerText()), 9000), 'a new recording too: ' + await news());
  ok(await A.evaluate(() => { const r = (s) => document.querySelector('#sheet-files ' + s).getBoundingClientRect(), under = (a, b) => b.top >= a.bottom - 1 && b.height > 0; return under(r('.file-photo'), r('.pick-photo .new-file')) && under(r('.file-row .file-name'), r('.file-row .new-file')) && under(r('.video-name'), r('.video-words .new-file')) && r('.file-row').height < 50 && r('.file-row .icon-action').right <= r('.file-row').right; }), 'right below each, and the row stays low');
  await A.locator('#sheet-files').scrollIntoViewIfNeeded(); await shot(A, 't206-new');
  await A.locator('.pick-photo-x').tap(); await wait(200); ok(await news() === 2 && !(await A.locator('.pick-photo').count()), '✕ still removes the photo'); await attach('Photo or file', [P1]); await save('First');
  // ---- there already: the yellow note, no "New file"
  await open('Second'); await attach('Photo or file', [P1, P2]); ok(await until(async () => await A.locator('.same-file').count() === 1 && await news() === 1) && await A.locator('.pick-photo').nth(1).locator('.new-file').count() === 1, 'only under the one that is new'); await shot(A, 't206-mixed');
  await attach('Photo or file', [P2]); await wait(600); ok(await A.locator('.pick-photo').count() === 3 && await news() === 1, 'chosen twice: only the first is new');
  await attach('Screen recording', REC); ok(await until(async () => /This recording is|These 2 files are/.test((await A.locator('.same-file').allInnerTexts()).join())), 'the recording is known'); ok(await news() === 1, 'and not called new'); await A.locator('.video-x').tap(); await save('Second');
  // ---- to a task that exists: said in the message below
  const go = (t) => A.evaluate((t) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = s.tasks.find(x => x.title === t).id; window.TreeFlowApp.render(); }, t), chip = '.focused-root-chips [data-quick="attach"]';
  await go('Second'); await choose(chip, 'Photo or file', [P3]); ok(await until(async () => await toast() === 'New file added'), await toast());
  await choose(chip, 'Photo or file', [pdf('x.pdf', 'one'), pdf('y.pdf', 'number two')]); ok(await until(async () => await toast() === '2 new files added'), await toast());
  await choose(chip, 'Photo or file', [pdf('z.pdf', 'the third one'), PDF]); ok(await until(async () => /This file is also in “First”/.test(await toast())), 'one is known: that is said: ' + await toast());
  // ---- added before there were fingerprints: maybe the same, so nothing is said
  await until(async () => (await task('Second')).files.every(f => !f.up), 15000);
  await local(A, `st.tasks.forEach(t => { if (t.files) t.files = t.files.map(({ fp, ...f }) => f); if (t.video) { const { fp, ...v } = t.video; t.video = v; } });`);
  await open('Third'); await attach('Photo or file', [P1, { ...PDF, name: 'other.pdf' }, pdf('fresh.pdf', 'something else entirely')]); ok(await until(async () => await news() === 1) && /fresh/.test(await A.locator('.file-row:has(.new-file)').innerText()), 'same name or size as an old one: silent; the other is new');
  await attach('Screen recording', REC); await until(async () => /found/.test(await A.locator('#sheet-files .video-card').innerText()), 9000); ok(!(await A.locator('.video-card .new-file').count()), 'as long as an old recording: silent');
  await A.setViewportSize({ width: 1280, height: 800 }); await wait(400); await shot(A, 't206-desk');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
