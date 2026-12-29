// In a team: the bar after creating a task shows who it is for; Activity shows everyone's and gives your filter back; you hear whether a given task's notification goes out.
const { chromium } = require('playwright');
const { ok, wait, until, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ub = await uidOf(B), ua = await uidOf(A);
  const S = (f, a) => A.evaluate(([f, a]) => new Function('s', 'a', 'return ' + f)(window.TreeFlowApp.getState(), a), [f, a]);
  await A.evaluate((me) => { document.getElementById('mode-execute').click(); const s = window.TreeFlowApp.getState(); s.personFilter = me; s.promptTimeTag = true; window.TreeFlowApp.render(); }, ua); await wait(200);
  await A.evaluate(() => document.getElementById('fab-add-task').click()); await wait(300); await A.fill('#task-title-input', 'Call them'); await A.click('#btn-save-task'); await wait(600);
  ok(await A.isVisible('#time-snackbar.show #ts-who .pav') && /For you/.test(await A.getAttribute('#ts-who', 'title')), 'the bar shows who it is for: ' + await A.getAttribute('#ts-who', 'title')); await A.screenshot({ path: 'screenshots/t221-bar.png' });
  await A.evaluate((ub) => { window.__put = []; const f = window.fetch; window.fetch = (u, o) => String(u) === '/api/push' ? (window.__put.push(o.body), Promise.resolve(new Response(JSON.stringify({ sent: 1, told: { [ub]: window.__reach } })))) : f(u, o); window.__reach = 1; }, ub);
  await A.click('#ts-options .ts-chip >> nth=0'); await wait(200); await A.click('#ts-due .ts-chip:text-is("Today")').catch(() => {}); await wait(500);
  const id = await S("s.tasks.find(t => t.title === 'Call them').id");
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; window.TreeFlowApp.render(); });
  const give = async (list) => { await A.evaluate(([id, list, d]) => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === id); t.dueDate = d; t.assigneeUid = list.length === 1 ? list[0] : null; t.assigneeUids = list.length > 1 ? list : null; t.updatedAt = Date.now(); window.__tfTeam.onLocalSave(); }, [id, list, new Date().toLocaleDateString('en-CA')]); };
  await give([ub]); ok(await until(async () => /will get a notification/.test(await A.textContent('#toast')), 12000), 'told that it goes out: ' + await A.textContent('#toast'));
  await give([ua]); await wait(800); await A.evaluate(() => { window.__reach = 0; }); await give([ub]); ok(await until(async () => /No notification: .* hasn't turned them on/.test(await A.textContent('#toast')), 12000), 'or that it does not: ' + await A.textContent('#toast'));
  // Activity: everyone's; back in Execute your own filter
  await A.evaluate((me) => { const s = window.TreeFlowApp.getState(); s.personFilter = me; window.TreeFlowApp.render(); }, ua); await A.click('#mode-recent'); await wait(300);
  ok(/Everyone/.test(await A.innerText('#person-filter-chip')) && /Recents/.test(await A.innerText('[data-act-type].active')) && await A.isVisible(`#task-output .task-row[data-task-id="${id}"]`), 'Activity: Recents of everyone');
  await A.click('#mode-execute'); await wait(300); ok(await S('s.personFilter') === ua, 'Execute: yours again');
  // Plan: always everyone, whatever you had chosen. Execute keeps yours
  const chip = () => A.innerText('#person-filter-chip'), tap = async (m) => { await A.click('#mode-' + m); await wait(250); };
  await tap('plan'); ok(/Everyone/.test(await chip()) && await S('s.personFilter') === null, 'Plan: everyone');
  await tap('recent'); await tap('execute'); ok(await S('s.personFilter') === ua, 'by way of Activity: Execute is still yours');
  await tap('plan'); await A.evaluate((me) => { window.TreeFlowApp.getState().personFilter = me; window.TreeFlowApp.render(); }, ua); ok(!/Everyone/.test(await chip()), 'a person can be chosen in Plan'); await tap('plan'); ok(/Everyone/.test(await chip()), 'tapping Plan again: everyone');
  await tap('recent'); await tap('plan'); ok(/Everyone/.test(await chip()), 'from Activity to Plan: everyone'); await tap('execute'); ok(await S('s.personFilter') === ua, 'and Execute is yours');
  await tap('team'); await tap('plan'); ok(/Everyone/.test(await chip()), 'from Team to Plan: everyone'); await tap('team'); await tap('execute'); ok(await S('s.personFilter') === ua, 'from Plan by way of Team: Execute is yours');
  await tap('plan'); await A.evaluate((id) => window.TreeFlowApp.openTask(id), id); await wait(250); await tap('execute'); ok(await S('s.personFilter') === ua, 'from a task opened in Plan too');
  // The ⋯ menu: a 🔒 never takes the tap of its row
  await A.click('#btn-more'); await wait(200); ok(await A.evaluate(() => [...document.querySelectorAll('#more-menu .more-item')].filter(e => e.offsetWidth && e.querySelector('.only-me')).every(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [.2, .4, .5, .6, .8].every(f => { const h = document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2); return h && !h.closest('.only-me'); }); })), 'every row of the menu works where you tap it'); await A.keyboard.press('Escape');
  await done(A, B); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
