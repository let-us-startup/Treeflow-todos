// The Dates box shows what the assignee already has: a line per person, and a bar under each day.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  const iso = (n) => A.evaluate((n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, n);
  const [y, d0, d1, d2, d3, d4] = [await iso(-1), await iso(0), await iso(1), await iso(2), await iso(3), await iso(4)];
  // 30h a week = 6h a day
  await local(A, `const n = Date.now(), t = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n, updatedAt: n }, x);
    st.tasks.push(t('late', 'Late', { assigneeUid: a.ub, dueDate: a.y, estimateMin: 120 }), t('td', 'Today job', { assigneeUid: a.ub, dueDate: a.d0, estimateMin: 180 }),
      t('tm', 'Tomorrow job', { assigneeUid: a.ub, dueDate: a.d1, estimateMin: 120 }), t('big', 'Big', { assigneeUid: a.ub, dueDate: a.d2, estimateMin: 480 }),
      t('dn', 'Done already', { assigneeUid: a.ub, dueDate: a.d1, estimateMin: 300, completed: true, completedAt: n }), t('own', 'Mine', { assigneeUid: a.ua, dueDate: a.d1, estimateMin: 420 }),
      t('par', 'Parent', { assigneeUid: a.ub, dueDate: a.d3, estimateMin: 600 }), t('k1', 'Kid', { parentId: 'par', estimateMin: 60 }), t('k2', 'Kid dated', { parentId: 'par', estimateMin: 90, dueDate: a.d4 }),
      t('x', 'Pick a day', { assigneeUid: a.ub, dueDate: a.d1, estimateMin: 240 }), t('no', 'Nobody', {}));`, { ua, ub, y, d0, d1, d2, d3, d4 });
  await wait(400);
  await A.evaluate(() => { const s = window.TreeFlowApp.getState(); s.personFilter = null; window.TreeFlowApp.render(); document.getElementById('mode-plan').click(); }); await wait(300);
  const D = '#dates-backdrop';
  const sheet = async (id) => { await A.evaluate((id) => document.querySelector(`#task-output .task-row[data-task-id="${id}"] [title="Edit task"]`).click(), id); await wait(350); await A.click('#sheet-dates-chip'); await wait(250); };
  const close = async () => { await A.click(D + ' .icon-btn'); await A.evaluate(() => document.getElementById('task-sheet-backdrop').click()); await wait(350); };
  const rows = () => A.$$eval(D + ' .dp-load-row', e => e.map(r => [...r.children].slice(1).map(c => c.textContent.trim()).join(' ')));
  // The level under a day (its month may be the next one)
  const bar = async (day) => { const m = await A.$eval(D + ' .dp-day', e => e.dataset.iso.slice(0, 7)); const go = day.slice(0, 7) > m ? 1 : day.slice(0, 7) < m ? -1 : 0; if (go) await A.click(`${D} .dp-nav[data-nav="${go}"]`);
    return A.$eval(`${D} .dp-day[data-iso="${day}"]`, e => { const b = e.querySelector('.dp-bar'); return b ? b.className.replace('dp-bar', '').trim() + ' ' + b.firstChild.style.width + e.getAttribute('aria-label').replace(/^.*?, (?=Dev|Olivia)/, ' ') : ''; }); };
  await sheet('x');
  ok((await rows()).join('|') === 'Dev Today 5h Tomorrow 2h of 6h', 'one person: overdue counts today; this task and done ones don\'t: ' + (await rows()).join('|'));
  const b0 = await bar(d0), b1 = await bar(d1), b2 = await bar(d2), b3 = await bar(d3), b4 = await bar(d4);
  ok(/^warn 83%/.test(b0) && /^ok 33%/.test(b1) && /^over 100%.*Dev has 8h/.test(b2), 'bars: nearly full, room, too much: ' + [b0, b1, b2].join(' / '));
  ok(/^ok 17%/.test(b3) && /^ok 25%/.test(b4), 'subtasks: on their own day, or the parent\'s: ' + [b3, b4].join(' / '));
  ok(await bar(y) === '', 'nothing under past days');
  await bar(d1); await shot(A, 'date-load');
  await A.setViewportSize({ width: 340, height: 700 }); await A.$$eval(D + ' .dp-load-v b', e => e.forEach(x => { x.textContent = '12h 45m'; })); await wait(100);
  ok(await A.$eval(D + ' .dp-load-row', r => r.scrollWidth <= r.clientWidth && r.querySelector('.dp-load-n').clientWidth >= 40), 'long hours fit on a small phone'); await A.setViewportSize({ width: 393, height: 852 }); await close();
  // Two people: picked in the sheet, before saving
  await A.evaluate(({ ua, ub }) => { const s = window.TreeFlowApp.getState(), t = s.tasks.find(t => t.id === 'x'); t.assigneeUid = null; t.assigneeUids = [ub, ua]; window.TreeFlowApp.render(); }, { ua, ub });
  await sheet('x'); const two = await rows();
  ok(two.length === 2 && two.some(r => /^Olivia Today 0m Tomorrow 7h of 6h$/.test(r)), 'two people: a line each: ' + two.join('|'));
  ok(/^over 100%.*Olivia has 7h/.test(await bar(d1)), 'the bar shows the busiest: ' + await bar(d1)); await shot(A, 'date-load-two'); await close();
  // Dating the parent moves its undated subtask along; the dated one stays
  await sheet('par'); ok(await bar(d3) === '' && /^ok 25%/.test(await bar(d4)), 'the task\'s own subtasks move with it'); await close();
  // A subtask with nobody of its own: its parent's person; nobody at all: nothing
  await sheet('k1'); ok((await rows()).length === 1 && /^Dev/.test((await rows())[0]), 'a subtask follows its parent\'s person'); await close();
  await sheet('no'); ok((await rows()).length === 0 && !(await A.$(D + ' .dp-bar')), 'nobody assigned: no line, no bars'); await close();
  // From a card's Due chip, and picking a day still works
  await A.click('#task-output .task-row[data-task-id="tm"] [data-quick="due"]'); await wait(250);
  ok((await rows()).length === 1, 'a card\'s Due chip shows it too'); await bar(d2); await A.click(`${D} .dp-day[data-iso="${d2}"] .dp-bar`, { force: true }).catch(() => {}); await wait(200);
  if (await A.isVisible(D + '.open')) await A.click(`${D} .dp-day[data-iso="${d2}"]`); await wait(200);
  ok(await until(() => B.evaluate((d) => window.TreeFlowApp.getState().tasks.find(t => t.id === 'tm').dueDate === d, d2)), 'the day is saved');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
