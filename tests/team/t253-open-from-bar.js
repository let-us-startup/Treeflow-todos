// A tap on a task in the bar's list always shows it: from every tab, also the Team tab, and when it is open already.
const { chromium } = require('playwright');
const path = require('path');
const { own, ok, wait, until, shot, twoPeople, done } = require('./helpers');
const MP4 = path.resolve(__dirname, '../fixtures/clip.mp4');
(async () => {
  const { ai, ctl, serve } = await require('./video-server')();
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser), errs = A.errs;
  await A.context().route(/\/api\/(video|file|cost)/, serve); await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000);
  const txt = async (sel) => (await A.locator(sel).count()) ? (await A.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '';
  const add = async (t) => { await A.evaluate(() => document.querySelector('.fab-add').click()); await wait(400); await A.fill('#task-title-input', t); await until(() => A.locator('#sheet-attach-chip').count()); const c = A.waitForEvent('filechooser'); await A.tap('#sheet-attach-chip'); await wait(200); await A.locator('#pick-backdrop.open .pick-item').filter({ hasText: 'Screen recording' }).tap(); await (await c).setFiles(own(MP4)); await until(async () => /Listening/.test(await txt('#sheet-files'))); await A.tap('#btn-save-task'); await wait(400); };
  let go; ai.hold = new Promise(r => { go = r; }); await A.context().route(/\/part\//, r => r.abort());
  await add('First'); await add('Second'); await until(async () => /AI is preparing 2/.test(await txt('#video-dock')));
  const list = async () => { await A.evaluate(() => document.getElementById('video-dock').onclick()); await wait(250); return txt('#pick-backdrop.open'); };
  const seen = () => A.evaluate(() => { const c = document.querySelector('.focused-root-card'), r = c && c.getBoundingClientRect(); return r && r.width ? { t: c.innerText.split('\n').slice(0, 3).join('|'), top: Math.round(r.top), hit: c.contains(document.elementFromPoint(innerWidth / 2, Math.max(r.top, 0) + 20)) } : null; });
  const id = await A.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'First').id);
  const shows = (s) => !!s && /First/.test(s.t) && s.hit && s.top >= 0 && s.top < 400, tap = async (n = 'First') => { await A.locator('#pick-backdrop.open .pick-row').filter({ hasText: n }).first().tap(); await wait(400); }, place = () => A.evaluate(() => { const x = document.querySelector('.tbx-close'); if (x) x.click(); });
  for (const before of [null, id]) for (const n of ['plan', 'execute', 'recent', 'team']) {
    await place(); await A.evaluate((i) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = i; window.TreeFlowApp.render(); }, before); await A.tap('#mode-' + n); await wait(400);
    if (before && n === 'plan') await A.evaluate((i) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = i; window.TreeFlowApp.render(); }, before);
    const l = await list(); ok(/First ✨ AI is writing it… · ⬆/.test(l), 'still written and uploaded: ' + l.slice(0, 130)); await tap(); const s = await seen(); ok(shows(s), `${n}${before ? ', opened before' : ''}: ${JSON.stringify(s)}`); if (n === 'team') await shot(A, 't253-team');
  }
  // from the Team tab it lies on top, and closing leads back there
  ok(/Team tab/.test(await txt('#tbx-title')), await txt('#tbx-title')); await list(); await tap('Second'); ok(/Second/.test((await seen()).t), 'another one from there'); await place(); await wait(300); ok(await A.getAttribute('#mode-team', 'aria-pressed') === 'true' && !(await seen()), 'closed: the Team tab again');
  // on its page already, scrolled down: its top comes back
  await A.tap('#mode-plan'); await A.evaluate((i) => { const s = window.TreeFlowApp.getState(); for (let k = 0; k < 25; k++) s.tasks.push({ id: 'k' + k, title: 'Sub ' + k, parentId: i, completed: false, tagIds: [], createdAt: 1, updatedAt: 1 }); s.focusedTaskId = i; window.TreeFlowApp.render(); scrollTo(0, 900); }, id); await wait(300); ok(!shows(await seen()), 'scrolled away'); await list(); await tap(); ok(shows(await seen()) && await A.locator('.focused-root-card.reveal-flash').count() === 1, 'its top is in sight again, and lights up'); await shot(A, 't253-lit');
  // while searching
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = null; s.searchQuery = 'Second'; window.TreeFlowApp.render(); }); await list(); await tap(); ok(shows(await seen()), 'from a search');
  A.errs = errs.filter(e => !/40[34]|410|Failed to load|ERR_/.test(e)); go();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
