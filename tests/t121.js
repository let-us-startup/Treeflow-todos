// Hide groups: ⋯ on a group header hides it; a line at the bottom lists hidden groups with Show.
// Saved views keep hidden groups; "Update view" saves changes back to a saved view.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const shot = (n) => p.screenshot({ path: require('path').resolve(__dirname, '../screenshots/' + n + '.png') });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => {
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const s = window.TreeFlowApp.getState();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: 1, updatedAt: 1, estimateMin: 60 }, x);
    s.tasks = [T('a', 'Due today', { dueDate: iso(0) }), T('b', 'Late one', { dueDate: iso(-2) }), T('c', 'Tomorrow job', { dueDate: iso(1) }),
      T('d', 'Far away', { dueDate: iso(30) }), T('e', 'Someday', {}), T('g', 'Running', { startDate: iso(-1), dueDate: iso(1) })];
    s.activeViewId = 'view-timeline';
    localStorage.setItem('treeflow_state_v1', JSON.stringify(s));
  });
  await p.reload(); await p.waitForTimeout(300);
  await p.tap('#mode-execute'); await p.waitForTimeout(150);
  await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  const groups = () => p.$$eval('#task-output .group-header .group-header-left', els => els.filter(e => !e.closest('.group-body')).map(e => e.textContent.trim()).join(','));
  const shown = () => p.$$eval('#task-output .task-title-btn', els => els.map(e => e.textContent.trim()).join(','));
  console.log('groups:', await groups());
  ok(/Tomorrow/.test(await groups()) && /Later/.test(await groups()), 'Timeline starts with all groups');
  const hide = async (label) => {
    await p.evaluate((label) => { const h = [...document.querySelectorAll('#task-output .group-header')].find(x => !x.closest('.group-body') && x.querySelector('.group-header-left').textContent.trim() === label); h.querySelector('.group-menu-btn').click(); }, label); await p.waitForTimeout(150);
    await p.tap('#pick-backdrop .pick-item:has-text("Hide this group")'); await p.waitForTimeout(200);
  };
  await hide('Tomorrow');
  ok(!/Tomorrow/.test(await groups()), 'Tomorrow hidden');
  ok((await shown()).includes('Running'), 'a range task still shows under Today');
  ok(!(await shown()).includes('Tomorrow job'), "Tomorrow's task is gone");
  for (const g of ['This Week', 'Later', 'No dates']) { if ((await groups()).includes(g)) await hide(g); }
  ok(await groups() === 'Overdue,Today', 'only Overdue and Today left: ' + await groups());
  ok(/hidden groups/.test(await p.textContent('#task-output .hidden-groups-line')), 'line lists hidden groups: ' + (await p.textContent('#task-output .hidden-groups-line')).trim());
  ok(await p.isVisible('#task-count-pill') && /^3 tasks/.test((await p.textContent('#task-count-pill')).trim()), 'pill counts shown tasks: ' + await p.textContent('#task-count-pill'));
  await shot('hidden-groups');

  // Filters dialog: note + Save as view "Today"
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(/Save keeps changes in/.test(await p.textContent('#drawer-scope-note')), 'dialog says how to keep changes: ' + await p.textContent('#drawer-scope-note'));
  ok(await p.isVisible('#btn-drawer-update-view') && (await p.textContent('#btn-drawer-update-view')) === 'Save' && await p.isEnabled('#btn-drawer-update-view'), 'Save offered on a built-in view after a change');
  await p.tap('#btn-drawer-save-view'); await p.waitForTimeout(200);
  await p.fill('#saveview-name', 'Today'); await p.tap('#btn-saveview-confirm'); await p.waitForTimeout(300);
  const v = await p.evaluate(() => window.TreeFlowApp.getState().views.find(x => x.name === 'Today'));
  ok(v && v.hiddenGroups && v.hiddenGroups.length === 3, 'saved view keeps the hidden groups');

  // Switching to the full Timeline shows everything; back to Today hides again
  await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  ok(/Tomorrow/.test(await groups()), 'Timeline view still has all groups');
  await p.tap('#views-bar .view-chip:has-text("Today")'); await p.waitForTimeout(250);
  ok(await groups() === 'Overdue,Today', 'Today view: Overdue and Today');

  // Show one again from the line, then Update view
  await p.tap('#task-output .hidden-groups-show'); await p.waitForTimeout(200);
  await p.tap('#pick-backdrop .pick-item:has-text("Tomorrow")'); await p.waitForTimeout(250);
  ok(/Tomorrow/.test(await groups()), 'Show brings Tomorrow back');
  await p.tap('#pick-backdrop .icon-btn').catch(() => {}); await p.waitForTimeout(150);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(await p.isEnabled('#btn-drawer-update-view') && (await p.textContent('#btn-drawer-update-view')) === 'Save', 'Save enabled after a change');
  await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(250);
  ok((await p.evaluate(() => window.TreeFlowApp.getState().views.find(x => x.name === 'Today').hiddenGroups.length)) === 2, 'Save saved it');
  ok(await p.isDisabled('#btn-drawer-update-view'), 'Save greys out once saved');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  await p.reload(); await p.waitForTimeout(300);
  ok(/Tomorrow/.test(await groups()) && !/Later/.test(await groups()), 'after reload: ' + await groups());

  // Save into a built-in view (Timeline): it keeps the hidden group on this device
  await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  ok(await p.isDisabled('#btn-drawer-update-view'), 'nothing changed: Save greyed out');
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  await hide('Later');
  await p.tap('#btn-toggle-drawer'); await p.waitForTimeout(200);
  await p.tap('#btn-drawer-update-view'); await p.waitForTimeout(250);
  await p.tap('#btn-close-drawer'); await p.waitForTimeout(150);
  await p.tap('#views-bar .view-chip:has-text("Today")'); await p.waitForTimeout(200);
  await p.tap('#views-bar .view-chip:has-text("Timeline")'); await p.waitForTimeout(250);
  ok(!/Later/.test(await groups()) && /Tomorrow/.test(await groups()), 'Timeline keeps its saved hidden group: ' + await groups());
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `✗ ${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
