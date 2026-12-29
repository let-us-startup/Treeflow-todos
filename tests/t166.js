// Later: a third group of statuses. Its tasks (and their subtasks) leave Execute, Priority and the time left, wait in a folded
// group at the end, stay in place in Plan, and come back with an Active status or on their due date.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../public/index.html'));
  const load = async (extra = '') => { await p.evaluate((extra) => { const s = window.TreeFlowApp.getState(); s.promptTimeTag = false; let n = 0; const day = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString('en-CA'); }; const T = (id, parentId, x) => Object.assign({ id, title: id, parentId, completed: false, tagIds: [], createdAt: ++n, updatedAt: 1, order: n }, x);
      s.tasks = [T('One', null, { estimateMin: 60, prioRank: 1 }), T('Two', null, { estimateMin: 30, prioRank: 2 }), T('Big', null), T('kid1', 'Big', { estimateMin: 45 }), T('kid2', 'Big', { estimateMin: 15 }), T('Dated', null, { dueDate: day(3) })]; new Function('s', 'day', extra)(s, day); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); }, extra); await p.reload(); await p.waitForTimeout(300); };
  const shot = (n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/t166-' + n + '.png') });
  const task = (id) => p.evaluate((id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id), id);
  const mode = async (m) => { await p.tap('#mode-' + m); await p.waitForTimeout(300); };
  const main = () => p.$$eval('#task-output .task-row', e => [...new Set(e.filter(x => !x.closest('.later-group, #prio-lane')).map(x => x.dataset.taskId))].join());
  const late = () => p.evaluate(() => { const g = document.querySelector('.later-group'); return g ? g.querySelector('.group-header').innerText.replace(/\s+/g, ' ').trim() + (g.querySelector('.group-body.collapsed') ? '' : ': ' + [...g.querySelectorAll('.task-row')].map(x => x.dataset.taskId).join()) : ''; });
  const status = async (id, name) => { await p.locator(`#task-output .task-row[data-task-id="${id}"] .task-checkbox`).first().tap(); await p.waitForTimeout(200); await p.tap(`#pick-backdrop .pick-item:has(.pick-name:text-is("${name}"))`); await p.waitForTimeout(300); };
  await load('s.collapsedTaskIds = {};');
  await mode('execute'); await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.showPriority = true; s.flatView = true; s.groupByPrimary = 'none'; s.dueFilter = []; s.selectedTagIds = []; s.statusFilter = []; s.collapsedTaskIds = {}; window.TreeFlowApp.render(); });
  ok(await late() === '', 'nothing put aside: no Later group'); const before = await p.textContent('#task-count-pill'); console.log('total:', before);
  ok(/2h 30m left/.test(before), 'all of it counts');
  await status('Two', 'Later'); ok(/^Later · out of Execute until you bring it back/.test(await p.textContent('#toast')), 'the message: ' + await p.textContent('#toast'));
  ok(!/Two/.test(await main()) && await late() === 'Later 1', 'left the list, folded at the end'); ok(!(await p.$('#prio-lane .task-row[data-task-id="Two"]')) && !!(await p.$('#prio-lane .task-row[data-task-id="One"]')), 'left Priority'); ok(/2h left/.test(await p.textContent('#task-count-pill')), 'not in the time left');
  await status('Big', 'Later'); ok(!/kid|Big/.test(await main()) && await late() === 'Later 2', 'a parent takes its subtasks along, counted once'); ok(/1h left/.test(await p.textContent('#task-count-pill')), 'their time too');
  await p.tap('.later-group .group-header'); await p.waitForTimeout(200); ok(await late() === 'Later 2: Two,Big', 'unfolds'); await p.locator('.later-group').scrollIntoViewIfNeeded(); await shot('execute');
  ok(await p.evaluate(() => { const g = document.querySelector('.later-group').getBoundingClientRect(); return [...document.querySelectorAll('#task-output .task-row')].every(r => r.closest('.later-group') || r.getBoundingClientRect().bottom <= g.top + 1); }), 'below everything else');
  await status('Two', 'Open'); ok(/Two/.test(await main()) && /#2/.test(await p.innerText('#prio-lane .task-row[data-task-id="Two"], #task-output .task-row[data-task-id="Two"]')) && !(await task('Two')).laterAt, 'back in its old place, Priority too');
  await status('Two', 'Later'); await p.tap('#toast button'); await p.waitForTimeout(250); ok(/Two/.test(await main()), 'Undo');
  await status('Dated', 'Later'); ok(/until (?!you)/.test(await p.textContent('#toast')), 'with a due date it says until when: ' + await p.textContent('#toast'));
  // group by status and timeline: still one group at the end
  for (const g of ['status', 'timeline']) { await p.evaluate((g) => { window.TreeFlowApp.getState().groupByPrimary = g; window.TreeFlowApp.render(); }, g); await p.waitForTimeout(150); ok(await p.locator('.later-group').count() === 1 && !/Dated|Big/.test(await main()), 'grouped by ' + g + ': ' + await late()); }
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.groupByPrimary = 'none'; s.statusFilter = ['later']; window.TreeFlowApp.render(); }); await p.waitForTimeout(150); ok(/Big/.test(await main()) && await late() === '', 'filtered by Later: in the list itself: ' + await main());
  await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.statusFilter = []; s.searchQuery = 'Big'; window.TreeFlowApp.render(); }); await p.waitForTimeout(150); ok(/Big/.test(await main()), 'search finds it'); await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.searchQuery = ''; s.focusedTaskId = 'Big'; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(/kid1/.test(await main()) && /2 later · Total 1h$/.test((await p.innerText('.focused-root-meta')).trim()), 'opened: its subtasks are there: ' + (await p.innerText('.focused-root-meta')).trim()); await p.evaluate(() => { window.TreeFlowApp.getState().focusedTaskId = null; window.TreeFlowApp.render(); });
  await mode('plan'); await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.collapsedTaskIds = {}; window.TreeFlowApp.render(); }); await p.waitForTimeout(150);
  ok(await p.locator('.later-group').count() === 0 && await main() === 'One,Two,Big,kid1,kid2,Dated', 'Plan: everything in its place: ' + await main()); ok(await p.$$eval('#task-output .task-row.parked', e => e.map(x => x.dataset.taskId).join()) === 'Big,kid1,kid2,Dated', 'dimmed'); await shot('plan');
  // due dates
  const due = 'const at = Date.now() - 5 * 864e5, L = (id, x) => Object.assign(s.tasks.find(t => t.id === id), { status: "later", laterAt: { _: at } }, x); s.collapsedTaskIds = {}; L("Dated", { dueDate: day(0) }); L("One", { dueDate: day(-9) }); L("Big"); s.tasks.find(t => t.id === "kid1").dueDate = day(-1);';
  await load(due); ok(await p.$$eval('#task-output .task-row.parked', e => e.map(x => x.dataset.taskId).join()) === 'One,Big,kid2', 'its day came: back; overdue already when put aside: stays; a subtask whose own day came: back'); ok(!(await p.$('.task-row[data-task-id="Dated"] .status-chip')), 'Open again');
  await mode('execute'); await p.evaluate(() => { const s = window.TreeFlowApp.getState(); s.flatView = true; s.groupByPrimary = 'none'; s.dueFilter = []; window.TreeFlowApp.render(); }); await p.waitForTimeout(150); const m = await main(); ok(/Dated/.test(m) && /kid1/.test(m) && !/Big|One|kid2/.test(m), 'Execute: ' + m);
  await p.locator('#task-output .task-row[data-task-id="Dated"] [data-quick="due"]').first().tap(); await p.waitForTimeout(250); ok(await p.isVisible('#dates-backdrop.open'), 'dates open'); const next = await p.evaluate(() => { const x = new Date(); x.setDate(x.getDate() + 2); return x.toLocaleDateString('en-CA'); });
  if (!(await p.$(`#dates-backdrop .dp-day[data-iso="${next}"]`))) { await p.locator('#dates-backdrop button[aria-label*="ext month"]').first().tap(); await p.waitForTimeout(150); }
  await p.tap(`#dates-backdrop .dp-day[data-iso="${next}"]`); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  const d = await task('Dated'); ok(d.dueDate > new Date().toLocaleDateString('en-CA') && !d.status && /Dated/.test(await main()), 'a new date after coming back does not send it away again: ' + d.dueDate + ' ' + d.status);
  // the editor
  await load('s.statusList = [{ id: "open", name: "Open", color: "#888888" }, { id: "x1", name: "Doing", color: "#3b82f6", done: false }, { id: "x2", name: "On hold", color: "#ef4444", done: false }, { id: "closed", name: "Closed", color: "#22c55e", done: true }];');
  await p.tap('#btn-more'); await p.waitForTimeout(150); await p.tap('#btn-manage-statuses'); await p.waitForTimeout(250);
  const ed = () => p.$$eval('.status-editor > .st-group, .status-editor > .st-row', e => e.map(x => x.matches('.st-group') ? x.firstChild.textContent.trim().toUpperCase() : x.querySelector('input').value).join()); ok(await ed() === 'ACTIVE,Open,Doing,On hold,LATER,Later,DONE,Closed', 'a list from before gets the group: ' + await ed()); await shot('editor');
  await p.tap('.st-row[data-id="x2"] [data-act="down"]'); await p.waitForTimeout(150); ok(await ed() === 'ACTIVE,Open,Doing,LATER,On hold,Later,DONE,Closed', 'down past the line: into Later');
  await p.tap('.st-row[data-id="later"] .st-remove'); await p.tap('.st-row[data-id="later"] .st-remove'); await p.waitForTimeout(150); ok(await ed() === 'ACTIVE,Open,Doing,LATER,On hold,DONE,Closed', 'Later itself can be deleted');
  await p.tap('.st-row[data-id="x2"] [data-act="down"]'); await p.waitForTimeout(150); ok(await ed() === 'ACTIVE,Open,Doing,LATER,DONE,On hold,Closed', 'an empty group stays there'); await p.tap('.st-row[data-id="x2"] [data-act="up"]'); await p.waitForTimeout(150); await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.TreeFlowApp.getState().statusList.map(s => s.name + (s.later ? '*' : '')).join()) === 'Open,Doing,On hold*,Closed', 'kept after a reload');
  await mode('plan'); await status('One', 'On hold'); ok(await p.locator('.task-row.parked[data-task-id="One"]').count() === 1, 'any status in the group puts a task aside');
  ok(!errs.length, 'no errors ' + errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
