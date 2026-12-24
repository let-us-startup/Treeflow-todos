// "Move down to subtask" in a team: a person picked by hand goes with the subtask; otherwise it follows the main task.
const { chromium } = require('playwright');
const { ok, wait, until, uidOf, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  const make = async (sub, main, pick) => {
    await A.click('#fab-add-task'); await wait(250); await A.fill('#task-title-input', sub);
    if (pick) { // untick me, tick Dev, confirm
      await A.click('#sheet-assign-chip'); await wait(250);
      await A.click('#pick-backdrop .pick-item:has-text("Olivia Owner")'); await wait(150);
      await A.click('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(150);
      await A.click('#pick-backdrop .pick-link'); await wait(200);
      ok(/Dev/.test(await A.textContent('#sheet-assign-chip')), 'Dev is picked: ' + await A.textContent('#sheet-assign-chip'));
    }
    await A.click('#btn-name-to-sub'); await wait(150);
    const chip = (await A.textContent('#sheet-assign-chip')).trim();
    await A.keyboard.type(main); await A.click('#btn-save-task'); await wait(400);
    return chip;
  };
  const get = (p, t) => p.evaluate((t) => { const T = window.TreeFlowApp.getState().tasks, x = T.find(a => a.title === t); return x && { who: x.assigneeUid || null, up: (T.find(a => a.id === x.parentId) || {}).title || null }; }, t);
  await make('Small one', 'Main one', false);
  ok(await until(async () => (await get(B, 'Small one')) && (await get(B, 'Main one'))), 'both reach the team');
  let s = await get(B, 'Small one'), m = await get(B, 'Main one');
  ok(s.up === 'Main one' && s.who === null && m.who === ua, 'nobody picked: main task is mine, the subtask follows it ' + JSON.stringify([s, m]));
  await A.evaluate(() => { try { localStorage.removeItem('treeflow_recent_places'); } catch (_) {} });
  const chip = await make('Small two', 'Main two', true);
  await until(async () => (await get(B, 'Small two')));
  s = await get(B, 'Small two'); m = await get(B, 'Main two');
  ok(s.up === 'Main two' && s.who === ub && m.who !== ub, 'picked by hand: goes with the subtask ' + JSON.stringify([s, m]) + ' main chip: ' + chip);
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
