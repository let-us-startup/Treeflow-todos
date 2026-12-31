// Stop AI and Generate again on a recording: in the Add Task box, on a created task, for a teammate, and in the first moments.
const { chromium } = require('playwright');
const path = require('path');
const { own, ok, wait, until, twoPeople, shot, done, URL: HOME } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4'), SILENT = MP4.replace('clip', 'silent');
(async () => {
  const { ai, ctl, store, log, serve, S: Step } = await require('./video-server')();
  const gate = () => { let f; const p = new Promise(r => { f = r; }); p.free = f; return p; };
  const browser = await chromium.launch(); let { A, B } = await twoPeople(browser); const ctx = A.context(), errs = A.errs;
  let slowSound = 0;
  for (const p of [A, B]) { await p.context().route(/\/api\/(video|file)/, async (r) => { if (slowSound && /\/sound$/.test(r.request().url())) await wait(slowSound); return serve(r); }); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  await wait(500);
  const CARD = '#sheet-files .video-card', ON = '.focused-root-card .video-card', txt = async (sel, p = A) => (await p.locator(sel).count()) ? (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '';
  const has = (sel, re, p = A, ms = 9000) => until(async () => re.test(await txt(sel, p)), ms);
  const open = async (title) => { await A.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); document.querySelector('.fab-add').click(); }); await wait(350); if (title) await A.fill('#task-title-input', title); };
  const attach = async (f = MP4) => { await until(() => A.locator('#sheet-attach-chip').count()); const c = A.waitForEvent('filechooser'); await A.tap('#sheet-attach-chip'); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(own(f)); };
  const task = (p, t) => p.evaluate((t) => { const s = window.TreeFlowApp.getState().tasks, x = s.find(y => y.title === t); return x ? { id: x.id, desc: x.description || '', video: x.video, kids: s.filter(y => y.parentId === x.id).length } : null; }, t);
  const focus = (p, id) => p.evaluate((id) => { window.TreeFlowApp.getState().focusedTaskId = id; window.TreeFlowApp.render(); }, id);
  const title = () => A.inputValue('#task-title-input'), desc = () => A.inputValue('#task-desc-input'), calls = () => ai.calls.filter(c => /streamGenerate/.test(c.u) && !/latest:/.test(c.u)).length;
  const saved = (id) => { const x = store.get('main/' + id + '.json'); return x ? JSON.parse(x.buf.toString()).state : ''; };
  ai.title = 'Improve the timer'; ai.brief = { background: '', todo: ['Add a pause button.'], keep: [], ask: [] };
  ai.answer = [Step('Add a pause button', '00:02'), Step('Show the time left', '00:05')];

  // ---- in the Add Task box, while it writes
  await open(); ai.pause = gate(); await attach(); ok(await has(CARD, /Stop AI/) && await until(async () => await title() === 'Improve the timer'), 'writes by itself, with a Stop AI button: ' + await txt(CARD)); await A.locator('#sheet-files').scrollIntoViewIfNeeded(); await shot(A, 'stop-1');
  await A.tap(CARD + ' .ai-stop'); ok(await has(CARD, /AI stopped Generate again/) && await title() === '' && !/✨/.test(await A.getAttribute('#task-title-input', 'placeholder')) && await A.isDisabled('#btn-save-task'), 'stopped: its title is gone: ' + await txt(CARD) + '|' + await title()); await shot(A, 'stop-2');
  await until(() => [...store.keys()].some(k => /\.json$/.test(k) && saved(k.slice(5, -5)) === 'stopped')); ai.pause.free(); ai.pause = null; await ai.job; await wait(1800); ok(await title() === '' && await desc() === '' && /AI stopped/.test(await txt(CARD)) && [...store.keys()].some(k => /\.sound$/.test(k)), 'the running job changes nothing, and the sound is kept');
  await A.tap(CARD + ' .ai-start'); ok(await has(CARD, /2 steps found/) && await title() === 'Improve the timer' && /Add a pause button/.test(await desc()) && !/Stop AI|Generate again/.test(await txt(CARD)), 'Generate again: ' + await txt(CARD));
  await A.tap(CARD + ' .video-x'); await wait(300); await A.fill('#task-title-input', ''); await A.fill('#task-desc-input', '');

  // ---- before the sound is even sent: the AI is never asked
  slowSound = 1500; let n = calls(); await A.fill('#task-title-input', 'Private one'); await attach(); await has(CARD, /Stop AI/); await A.tap(CARD + ' .ai-stop'); ok(await has(CARD, /AI stopped/), 'stopped at once'); await wait(2500); slowSound = 0;
  // closed and opened again: still stopped
  await A.close(); A = await ctx.newPage(); A.errs = errs; A.on('pageerror', e => errs.push(e.message)); await A.goto(HOME); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await until(() => A.locator('#video-dock').count()); await A.tap('#video-dock'); await wait(400); ok(await has(CARD, /AI stopped Generate again/) && await title() === 'Private one', 'the app was closed: still stopped');
  await A.tap('#btn-save-task'); ok(await until(async () => { const t = await task(B, 'Private one'); return t && t.video && !t.video.up; }, 15000), 'created: the video goes up'); await wait(1500);
  let t = await task(B, 'Private one'); ok(saved(t.video.id) === 'stopped' && !t.desc && !t.kids, 'and nothing was written: ' + saved(t.video.id)); const asked = calls() - n;
  await focus(A, t.id); ok(await has(ON, /AI stopped Generate again/), 'on the task: ' + await txt(ON)); await shot(A, 'stop-3'); ok(!(await A.locator('#video-dock').count()), 'no bar about it');
  ok(!/Writing|review/.test(await txt('.stage-wrap')), 'no badge');

  // ---- a teammate starts it, and stops it
  await focus(B, t.id); ok(await has(ON, /AI stopped Generate again/, B), 'a teammate sees it too'); ai.hold = gate(); await B.tap(ON + ' .ai-start'); ok(await has(ON, /Stop AI/, B), 'started: ' + await txt(ON, B)); await until(() => saved(t.video.id) === 'working');
  await B.tap(ON + ' .ai-stop'); ok(await has(ON, /AI stopped/, B) && await until(() => saved(t.video.id) === 'stopped'), 'and stopped'); ai.hold.free(); ai.hold = null; await ai.job; await wait(1500); ok(saved(t.video.id) === 'stopped' && /AI stopped/.test(await txt(ON, B)) && !(await task(B, 'Private one')).desc, 'the old job stays quiet');
  await B.tap(ON + ' .ai-start'); ok(await has(ON, /2 steps found/, B) && await until(async () => /Add a pause button/.test((await task(B, 'Private one') || {}).desc)), 'again, to the end: ' + await txt(ON, B));

  // ---- no name typed, stopped after it was created: the first name comes back, and Generate again gives the real one
  await open(); ai.pause = gate(); ai.hold = gate(); await attach(); await has(CARD, /Listening/); await wait(400); await A.tap('#btn-save-task'); await wait(500); ai.hold.free(); ai.hold = null; ok(await until(async () => await task(A, 'Improve the timer')), 'named by the AI'); t = await task(A, 'Improve the timer'); await focus(A, t.id); await has(ON, /Stop AI/); await A.tap(ON + ' .ai-stop');
  const name = () => A.evaluate((id) => window.TreeFlowApp.getState().tasks.find(x => x.id === id).title, t.id); ok(await until(async () => /^Recording · /.test(await name())), 'stopped: ' + await name()); ai.pause.free(); ai.pause = null; await wait(3000); ok(/^Recording · /.test(await name()) && /AI stopped/.test(await txt(ON)), 'it stays so');
  await A.tap(ON + ' .ai-start'); ok(await until(async () => await name() === 'Improve the timer') && await has(ON, /2 steps found/), 'Generate again names it: ' + await name());

  // ---- no sound; no connection
  await open('Silent'); await attach(SILENT); await has(CARD, /No sound to listen to/); await A.tap(CARD + ' .ai-stop'); await has(CARD, /AI stopped/); n = calls(); await A.tap('#btn-save-task'); await until(async () => { const x = await task(B, 'Silent'); return x && x.video && !x.video.up; }, 15000); await wait(800); t = await task(B, 'Silent'); ok(saved(t.video.id) === 'stopped' && calls() === n, 'without sound: stays off after the upload');
  await open('Offline'); ai.hold = gate(); await attach(); await has(CARD, /Listening/); await wait(800); ctl.down = true; await A.tap(CARD + ' .ai-stop'); ok(await has('.toast', /Couldn't stop/) || /Stop AI/.test(await txt(CARD)), 'no connection: it says so'); ok(await has(CARD, /Stop AI/), 'and the button is back'); ctl.down = false; ai.hold.free(); ai.hold = null;
  ok(asked === 0, 'the AI was never asked for the private one: ' + asked);
  A.errs = A.errs.filter(e => !/404|410|Failed to load|ERR_/.test(e)); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
