// The person filter takes several people at once, nobody included.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await A.evaluate((asha) => { const T = window.__tfTeam; return T.fb.updateDoc(T.teamRef, { ['members.' + asha]: { name: 'Asha Third', email: 'asha@test.dev', role: 'member' } }); }, 'uid-asha');
  await until(() => A.evaluate(() => Object.keys(window.__tfTeam.teamData.members).length === 3));
  await local(A, `const n = Date.now(); const T = (id, title, x) => st.tasks.push(Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '' }, x));
    T('O', 'Olivia work', { assigneeUid: a[0] }); T('D', 'Dev work', { assigneeUid: a[1] }); T('S', 'Asha work', { assigneeUid: a[2] }); T('N', 'Nobody work'); T('B', 'Both work', { assigneeUids: [a[0], a[1]] });
    T('P1', 'Prio dev', { assigneeUid: a[1], prioRank: 1 }); T('P2', 'Prio asha', { assigneeUid: a[2], prioRank: 2 }); T('P3', 'Prio nobody', { prioRank: 3 });
    st.activeViewId = 'view-all'; st.personFilter = null;`, [ua, ub, 'uid-asha']);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) >= 8);
  const chip = (p = A) => p.evaluate(() => document.querySelector('.person-chip-l').textContent);
  const list = () => A.evaluate(() => [...document.querySelectorAll('#task-output .task-title-btn')].filter(e => e.offsetParent).map(e => e.textContent.trim()).sort().join());
  const pf = () => A.evaluate(() => window.TreeFlowApp.getState().personFilter);
  const open = async () => { await A.tap('#person-filter-chip'); await wait(250); };
  const tick = async (n) => { await A.tap(`#pick-backdrop .pick-tick[aria-label^="${n}"]`); await wait(200); };
  const isOpen = () => A.isVisible('#pick-backdrop.open');
  const foot = async () => (await A.$('#pick-backdrop .pick-foot .btn')) ? A.textContent('#pick-backdrop .pick-foot .btn') : '';
  ok(await chip() === 'Everyone', 'starts on Everyone');
  await open(); ok(await foot() === '', 'nothing ticked: no Show button');
  await tick('Olivia'); ok(await isOpen() && await chip() === 'Mine' && await foot() === 'Show 2 open tasks', 'one ticked, list stays open: ' + await foot());
  await tick("Nobody"); ok(await chip() === "Mine + Nobody's" && await foot() === 'Show 4 open tasks', "me and nobody's: " + await chip() + ' / ' + await foot());
  ok(await list() === 'Both work,Nobody work,Olivia work,Prio nobody', 'the list already shows both: ' + await list());
  await tick('Dev'); ok(await chip() === '3 selected' && await foot() === 'Show 6 open tasks', 'three: a shared task counts once: ' + await foot());
  await shot(A, 'person-filter-many');
  const fit = await A.evaluate(() => { const m = document.querySelector('#pick-backdrop .modal').getBoundingClientRect(); return [...document.querySelectorAll('#pick-backdrop .pick-item, #pick-backdrop .pick-tick')].every(e => { const r = e.getBoundingClientRect(); return r.left >= m.left && r.right <= m.right; }) && document.querySelector('.pick-tick').offsetWidth >= 44 && document.querySelector('.pick-tick').offsetHeight >= 44; });
  ok(fit, 'rows fit, boxes are easy to hit');
  await A.tap('#pick-backdrop .pick-foot .btn'); await wait(200); ok(!(await isOpen()) && (await list()).split(',').filter(t => t === 'Both work').length === 1 && !(await list()).includes('Asha'), 'Show closes it; the shared task is there once');
  const c = await A.evaluate(() => { const r = document.getElementById('person-filter-chip').getBoundingClientRect(); return r.right <= innerWidth && document.querySelectorAll('#person-filter-chip .pav').length === 3 && r.height < 32; }); ok(c, 'chip: three faces, on one line');
  await shot(A, 'person-chip-many');
  // Kept after a reload, and in every mode
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready && !document.body.classList.contains('team-gate'))); await wait(400);
  ok(Array.isArray(await pf()) && (await pf()).length === 3 && await chip() === '3 selected', 'kept when the app comes back');
  await open(); await tick('Olivia'); ok(await chip() === "Dev + Nobody's", 'unticked: ' + await chip());
  await A.tap('#pick-backdrop .icon-btn'); await wait(150);
  // Priority: one list, 1, 2 …
  await A.tap('#mode-execute'); await wait(300); await A.evaluate(() => { window.TreeFlowApp.getState().showPriority = true; window.TreeFlowApp.getState().prioShowAll = true; window.TreeFlowApp.render(); }); await wait(150);
  const prio = await A.evaluate(() => [...document.querySelectorAll('#prio-lane .task-row')].map(r => r.querySelector('.task-title-btn').textContent.trim()).join()); ok(prio === 'Prio dev,Prio nobody', 'priority of both in one list: ' + prio);
  // Activity: what those people did
  await local(A, `const n = Date.now(); [['x1', a[0]], ['x2', a[1]], ['x3', a[2]]].forEach(([id, u], i) => st.tasks.push({ id, title: 'Finished ' + i, parentId: null, completed: true, completedAt: n, completedBy: u, tagIds: [], createdAt: n, updatedAt: n, assigneeUid: u, dueDate: '' }));`, [ua, ub, 'uid-asha']);
  await A.evaluate(([o, d]) => { const s = window.TreeFlowApp.getState(); s.personFilter = [o, d]; window.TreeFlowApp.render(); }, [ua, ub]);
  await A.tap('#mode-recent'); await A.evaluate((l) => { window.TreeFlowApp.getState().personFilter = l; }, [ua, ub]); await A.tap('[data-act-type="all"]'); await until(async () => /Finished 0/.test(await A.textContent('#task-output')), 4000);
  await A.tap('[data-act-type="completed"]'); await wait(200);
  const act = await A.textContent('#task-output'); ok(/Finished 0/.test(act) && /Finished 1/.test(act) && !/Finished 2/.test(act), 'Activity: both people, not the third');
  await A.tap('#mode-plan'); await wait(250);
  // A name: just that person. Everyone: clears
  await open(); await A.tap('#pick-backdrop .pick-item:has-text("Dev Eloper")'); await wait(250); ok(!(await isOpen()) && await pf() === ub && await chip() === 'Dev', 'tap a name: only that person, closed');
  await A.evaluate(() => document.getElementById('fab-add-task').click()); await wait(300); ok(/Dev/.test(await A.textContent('#task-sheet')), 'one person: a new task is for them'); await A.keyboard.press('Escape'); await wait(250);
  await open(); await tick('Asha'); await A.tap('#pick-backdrop .pick-foot .btn'); await wait(200); await A.evaluate(() => document.getElementById('fab-add-task').click()); await wait(300); ok(!/Dev|Asha/.test(await A.textContent('#task-sheet')), 'several: the filter doesn\'t fill in a person'); await A.keyboard.press('Escape'); await wait(250);
  // Someone leaves the team
  await A.evaluate((u) => { const s = window.TreeFlowApp.getState(); s.personFilter = [u, 'uid-gone']; window.TreeFlowApp.render(); }, ub); await wait(200); ok(await pf() === ub && await chip() === 'Dev', 'someone who left drops out');
  await open(); await A.tap('#pick-backdrop .pick-item:has-text("Everyone")'); await wait(250); ok(await pf() === null && await chip() === 'Everyone' && (await list()).includes('Asha work'), 'Everyone clears it');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
