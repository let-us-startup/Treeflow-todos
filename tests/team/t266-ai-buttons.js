// Buttons that let AI write: the others see each only while that part isn't written yet; whoever creates a task can turn them off for the others.
const { chromium } = require('playwright');
const { ok, wait, until, twoPeople, shot, done } = require('./helpers');
(async () => {
  const { serve } = await require('./video-server')();
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser); // A: the owner, B: a member
  for (const p of [A, B]) { await p.context().route(/\/api\/(video|file|cost|voice|subtasks|refine|writing)/, serve); await p.context().route(/\/api\/preview/, r => r.fulfill({ json: {} })); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  const NOTE = '\n\n(Before you start: if any to-do above still says REFERENCE NEEDED, ask me for it.)', LONG = 'Repair the pay button on the last page.\nWrite the price above it.\nTell the shop.';
  const S = (p, f, a) => p.evaluate(f, a), find = (p, t) => S(p, (t) => { const x = window.TreeFlowApp.getState().tasks.find(y => y.title === t); return x ? { id: x.id, noAi: x.noAi } : null; }, t);
  const go = async (p, t) => { await until(() => find(p, t)); const { id } = await find(p, t); await S(p, (id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(400); };
  const card = async (p) => [await p.locator('.card-refine').count(), await p.locator('.card-subs').count()].join();
  const openBox = async (p) => { await S(p, () => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); document.querySelector('.fab-add').click(); }); await wait(400); };
  const edit = async (p) => { await p.tap('#focused-root-edit-btn'); await wait(400); const r = await S(p, () => ['btn-refine', 'btn-make-subs'].map(i => +!document.getElementById(i).hidden).join()); return r; };
  const shut = async (p) => { await S(p, () => document.getElementById('task-sheet-backdrop').click()); await wait(400); };
  const more = async (p) => { await p.tap('#sheet-more-chip'); await wait(300); };
  const add = async (p, t, d, off) => { await openBox(p); await p.fill('#task-title-input', t); await p.fill('#task-desc-input', d); if (off) { await more(p); await p.tap('#more-noai'); await wait(300); } await p.tap('#btn-save-task'); await wait(400); };
  await openBox(A); await until(() => A.locator('#sheet-attach-chip').count()); await S(B, () => window.TreeFlowApp.render()); await openBox(B); await until(() => B.locator('#sheet-attach-chip').count()); await shut(A); await shut(B);

  // ---- nothing made with AI yet: a teammate can
  await add(A, 'Plain', LONG); await go(B, 'Plain'); ok(await card(B) === '1,1', 'typed by hand: both buttons: ' + await card(B)); ok(await edit(B) === '1,1', 'the Edit box too'); await shut(B);
  // ---- the text is written by AI, no subtasks
  await add(A, 'Written', LONG + NOTE); await go(B, 'Written'); ok(await card(B) === '0,1', 'text made: only subtasks are offered: ' + await card(B)); ok(await edit(B) === '0,1', 'the Edit box too'); await shut(B);
  await go(A, 'Written'); ok(await edit(A) === '1,1', 'whoever created it can write it again there'); await shut(A);
  // ---- subtasks too
  const w = await find(A, 'Written'); await S(A, (id) => { const T = window.TreeFlowApp, n = Date.now(); T.getState().tasks.push({ id: 'kid1', title: 'Kid', description: '', parentId: id, completed: false, tagIds: [], createdAt: n, updatedAt: n }); T.save ? T.save() : 0; T.render(); }, w.id);
  await S(B, (id) => { const T = window.TreeFlowApp, n = Date.now(); if (!T.getState().tasks.some(t => t.id === 'kid1')) T.getState().tasks.push({ id: 'kid1', title: 'Kid', description: '', parentId: id, completed: false, tagIds: [], createdAt: n, updatedAt: n }); }, w.id);
  await go(B, 'Written'); ok(await card(B) === '0,0' && await edit(B) === '0,0', 'everything made: no AI button for the teammate'); await shut(B);

  // ---- turned off while creating
  await openBox(A); await A.fill('#task-title-input', 'Quiet'); await A.fill('#task-desc-input', LONG); await more(A); ok(/Turn off AI for others/.test(await A.innerText('#more-noai')), 'under More: ' + (await A.innerText('#more-noai')).replace(/\s+/g, ' ')); await shot(A, 'noai-1'); await A.tap('#more-noai'); await wait(300);
  ok(/AI off for others/.test(await A.innerText('#sheet-noai-chip')), 'the box says so'); await shot(A, 'noai-2'); ok(await A.evaluate(() => { const b = document.getElementById('btn-save-task').getBoundingClientRect(); return b.bottom <= innerHeight && b.top > 0; }), 'Create stays in sight'); await A.tap('#btn-save-task');
  await until(async () => (await find(B, 'Quiet') || {}).noAi); await go(B, 'Quiet'); ok(await card(B) === '0,0', 'the teammate has no AI button'); await shot(B, 'noai-3'); ok(await edit(B) === '0,0' && await B.$eval('#btn-voice', e => e.hidden), 'nor in the Edit box, 🎤 included'); await more(B); ok(!(await B.locator('#more-noai').count()), "and can't turn it on"); await S(B, () => document.querySelector('#pick-backdrop').click()); await shut(B);
  await go(A, 'Quiet'); ok(await card(A) === '1,1', 'whoever created it still has them');
  // on again, from the Edit box
  await edit(A); await A.tap('#sheet-noai-chip'); await wait(200); ok(!(await A.locator('#sheet-noai-chip').count()), 'a tap on the chip turns it on'); await A.tap('#btn-save-task'); ok(await until(async () => (await find(B, 'Quiet')).noAi === false), 'saved'); await go(B, 'Quiet'); ok(await card(B) === '1,1', 'the buttons are back: ' + await card(B));
  // ---- a member creates one and turns it off; the owner keeps the buttons. The next new task starts with AI on
  await add(B, 'Mine', LONG, true); ok(await until(async () => (await find(A, 'Mine') || {}).noAi), 'a member can too'); await go(A, 'Mine'); ok(await card(A) === '1,1', 'the owner still sees them'); await openBox(B); ok(!(await B.locator('#sheet-noai-chip').count()), 'on again for the next task');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
