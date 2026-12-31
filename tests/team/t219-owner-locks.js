// 🔒 on everything only the owner has: the Claude label, the ⋯ menu, groups, a team view's name, priorities, statuses. A teammate sees none of it.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, lettingFilter, done } = require('./helpers');
const box = '#only-me-backdrop';
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  await A.route('**/api/claude', r => r.fulfill({ json: { ok: true } })); // (its server part: t218)
  await local(A, `[['a', 'Bank'], ['b', 'Milk']].forEach(([id, title], i) => st.tasks.push({ id, title, parentId: null, completed: false, tagIds: [], createdAt: Date.now() + i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  for (const p of [A, B]) { await p.evaluate(() => { window.TreeFlowApp.getState().personFilter = null; window.TreeFlowApp.render(); }); await p.click('#mode-execute'); await wait(150); await p.click('#views-bar .view-chip:has-text("Timeline")'); await wait(250); }
  const says = async (p, sel) => { await p.locator(sel).first().tap(); await wait(200); const t = await p.innerText(box); await p.tap(box + ' [aria-label="Close"]'); await wait(100); return t; };
  // The Claude label on a row
  await A.evaluate(() => window.__tfTeam.claudeGive(['a']));
  ok(await until(async () => /Claude: waiting\s*🔒/.test(await A.innerText('#task-output .claude-chip'))), 'the label has 🔒'); await shot(A, 't219-row');
  ok(/doesn't see which tasks you gave to Claude/.test(await says(A, '.claude-chip [data-only-me]')) && !(await A.evaluate(() => window.TreeFlowApp.getState().focusedTaskId)), 'a tap explains, and does not open the task');
  ok(!await B.$('.claude-chip'), 'a teammate has no label');
  // The menu
  const menu = async (p) => { await p.tap('#btn-more'); await wait(150); const t = await p.innerText('#more-menu'); await shot(p, 't219-menu-' + (p === A ? 'owner' : 'member')); await p.keyboard.press('Escape'); await p.evaluate(() => document.getElementById('more-menu').classList.remove('open')); return t; };
  let t = await menu(A); ok(/Team settings\s*🔒/.test(t) && /Download team backup\s*🔒/.test(t) && !/Reports\s*🔒/.test(t), 'owner: 🔒 in the menu');
  t = await menu(B); ok(!/Team settings|backup/i.test(t) && !/🔒/.test(t), 'member: none of them');
  const tags = () => A.evaluate(() => /🔒/.test(document.getElementById('btn-manage-tags').textContent)), perm = (k, v) => A.evaluate(([k, v]) => window.__tfTeam.fb.updateDoc(window.__tfTeam.teamRef, { ['settings.perms.' + k]: v }), [k, v]);
  await perm('devEditTags', false); ok(await until(tags) && await until(() => B.evaluate(() => document.getElementById('btn-manage-tags').hidden)), 'Tags: 🔒 when members have no Tags'); await perm('devEditTags', true); ok(await until(async () => !(await tags())), 'and none when they do');
  // Groups and the view's name
  ok(/🔒/.test(await A.innerText('#btn-add-view-group')) && !await B.$('#btn-add-view-group'), 'Add group'); ok(/only you can add or change/.test(await says(A, '#btn-add-view-group [data-only-me]')) && !await A.$('#group-dialog.open'), 'its 🔒 only explains'); await shot(A, 't219-add');
  await A.evaluate(() => { const T = window.TreeFlowApp, st = T.getState(), v = st.views.find(v => v.id === st.activeViewId); v.extraGroups = [{ id: 'g1', name: 'All', groupByPrimary: 'none', sortBy: 'manual', dueFilter: [], statusFilter: [], selectedTagIds: [] }]; T.render(); });
  await A.locator('[data-group-id="g1"] .group-menu-btn').tap(); await wait(200); ok(/Edit\s*🔒[\s\S]*Remove\s*🔒/.test(await A.innerText('#pick-backdrop')), "a team view's group"); await shot(A, 't219-group'); await A.tap('#pick-backdrop [aria-label="Close"]');
  const save = async (p, name, team) => { await p.click('#btn-toggle-drawer'); await wait(200); await p.click('#btn-drawer-save-view'); await wait(200); await p.fill('#saveview-name', name); if (await p.isVisible('#saveview-scope')) await p.click(`#saveview-scope label:has-text("${team ? 'team' : 'Only me'}")`); await p.click('#btn-saveview-confirm'); await wait(500); await p.click('#btn-toggle-drawer'); await wait(250); const t = await p.innerText('#btn-view-rename') + await p.innerText('#btn-drawer-delete-view'); await shot(p, 't219-view-' + name); await p.click('#btn-close-drawer'); await wait(150); return t; };
  t = await save(A, 'Ours', true); ok(/Rename\s*🔒Delete view\s*🔒/.test(t), 'a team view: ' + t); t = await save(A, 'Mine', false); ok(!/🔒/.test(t), 'your own view: no lock on its buttons: ' + t); t = await save(B, 'Hers'); ok(!/🔒/.test(t), "a member's own neither: " + t);
  // Priority
  const star = async () => { await A.evaluate(() => document.querySelector('#task-output .task-row[data-task-id="b"] .prio-action').click()); await wait(150); const n = await A.$$eval('.prio-menu .only-me', l => l.length), h = await A.innerText('.prio-menu-head'); await shot(A, 't219-star'); return { n, h }; };
  let s = await star(); ok(s.n === 1 && /🔒/.test(s.h) && !await B.$('.prio-action'), 'only the owner sets priorities: one 🔒, at the top: ' + JSON.stringify(s)); await A.keyboard.press('Escape');
  await A.evaluate(() => { const m = document.querySelector('.prio-menu'); if (m) document.querySelector('#task-output .task-row[data-task-id="b"] .prio-action').click(); });
  await perm('devReorderPrio', true); await until(() => B.evaluate(() => window.__tfTeam.perm('devReorderPrio'))); await wait(300); s = await star(); ok(s.n === 1 && !/🔒/.test(s.h), 'members may too: only Do it now has it: ' + JSON.stringify(s));
  ok(!/🔒/.test(await B.innerText('#task-output')), "no 🔒 in a teammate's list");
  done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
