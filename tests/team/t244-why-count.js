// "How it's counted": a number in the Team tab or in Execute can be tapped, and the box behind it holds the tasks that make it up
// (their times add up to it), the fields and rules used, and what was left out and why. A group's header counts what is hidden in it.
const { chromium } = require('playwright');
const { ok, wait, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser), ub = await uidOf(B), ua = await uidOf(A);
  const D = await A.evaluate(() => { const iso = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); }; return { y: iso(-1), t: iso(0), n3: iso(3), far: iso(20) }; });
  const make = `const n = Date.now(), D = a.D, me = a.me; let i = 0;
    const T = (id, x) => st.tasks.push(Object.assign({ id, title: id, description: '', parentId: null, completed: false, tagIds: [], createdAt: ++i, updatedAt: 1, order: i, assigneeUid: me, dueDate: '', estimateMin: 60 }, x));
    T('Late', { dueDate: D.y, estimateMin: 45 }); T('To discuss', { dueDate: D.y, estimateMin: 30, status: 'discuss' }); T('No time', { dueDate: D.t, estimateMin: null });
    T('Parent', { dueDate: D.y, estimateMin: 600 }); T('Sub', { parentId: 'Parent', estimateMin: 20 }); T('Big', { dueDate: D.t, estimateMin: 300 }); T('Piece', { parentId: 'Big', estimateMin: null });
    T('Four days', { startDate: D.t, dueDate: D.n3, estimateMin: 80 }); T('Put aside', { dueDate: D.t, status: 'later', laterAt: { _: n } }); T('Resting', { startDate: D.y, dueDate: D.far, dayDone: { _: n } });
    T('Undated'); T('Far', { dueDate: D.far }); T('Closed', { dueDate: D.t, completed: true, completedAt: n, completedBy: me, estimateMin: 15 }); T('Shared', { dueDate: D.t, assigneeUid: null, assigneeUids: [a.ua, a.ub], estimateMin: 10 });
    const v = (id, x) => st.views.push(Object.assign({ id, name: id, builtin: false, personal: true, groupByPrimary: 'timeline', groupBySecondary: 'none', sortBy: 'manual', showCompleted: false, includeSubtasks: true, flatView: false, selectedTagIds: [], dueFilter: [], statusFilter: [], personFilter: null, hiddenGroups: [], groupHides: [], groupOpts: [], extraGroups: [] }, x));
    v('days', { hiddenGroups: ['tomorrow', 'week', 'later', 'none'].map(k => ({ spec: 'timeline', key: 'timeline::' + k, label: k })), groupHides: [{ spec: '*', key: '*', hide: ['s:discuss'] }] });
    v('tags', { groupByPrimary: 'priority', groupHides: [{ spec: '*', key: '*', hide: ['s:discuss'] }] });`;
  await local(A, make, { D, me: ua, ua, ub }); await wait(500);
  const flat = (t) => t.replace(/\s+/g, ' ').trim(), mins = (t) => { const m = t.match(/(?:(\d+)h)? ?(?:(\d+)m)?/); return (+(m[1] || 0)) * 60 + +(m[2] || 0); };
  const box = async (p) => p.evaluate(() => ({ title: document.querySelector('#pick-backdrop .modal-title').textContent, sum: document.querySelector('.why-sum').textContent, text: document.querySelector('.why-box').textContent.replace(/\s+/g, ' '),
    parts: [...document.querySelectorAll('.why-box .why-part')].map(d => ({ name: d.querySelector('summary span').textContent, n: (d.querySelector('.count-pill') || {}).textContent, rows: [...d.querySelectorAll('.why-row')].map(r => [r.dataset.task, r.querySelector('.pick-sub').textContent]) })) }));
  // The minutes that the rows say they add
  const adds = (b) => b.parts.filter(x => /^Counted|^Only their/.test(x.name)).flatMap(x => x.rows).reduce((n, [, t]) => { const m = t.match(/⏱ ((?:\d+h ?)?(?:\d+m)?)(?: × (\d+))?/); return n + (m ? mins(m[1]) * (+m[2] || 1) : 0); }, 0);
  const counted = (b) => b.parts.filter(x => /^Counted/.test(x.name)).reduce((n, x) => n + +x.n, 0), why = (b, id) => b.parts.filter(x => x.rows.some(r => r[0] === id)).map(x => x.name + ': ' + x.rows.find(r => r[0] === id)[1]).join(' + ');
  const close = async (p) => { await p.click('#pick-backdrop .icon-btn'); await wait(150); };
  const team = async (p, range) => { await p.click('#mode-team'); await wait(150); await p.click(`#team-page [data-range="${range}"]`); await wait(200); };
  await team(A, 'today'); await shot(A, 't244-cards');
  const card = flat(await A.innerText(`#team-page .wl-card[data-person="${ua}"]`)), told = card.match(/(\d+) to go · ((?:\d+h ?)?(?:\d+m)?)/);
  await A.click(`#team-page [data-why="${ua}"]`); await wait(200); let b = await box(A); await shot(A, 't244-team');
  ok(told && counted(b) === +told[1] && adds(b) === mins(told[2]), `Team, today: the box adds up to the card: ${card} | ${counted(b)} ${adds(b)}`);
  ok(counted(b) === 7 && adds(b) === 45 + 30 + 20 + 300 + 20 + 10, 'Late, To discuss, Sub, No time, Piece, Four days, Shared: ' + b.text);
  ok(/^Not counted: parents of counted tasks/.test(why(b, 'Parent')) && /its own 10h isn't used, its subtasks have a time/.test(why(b, 'Parent')), why(b, 'Parent'));
  ok(/Only their time is counted.*⏱ 5h/.test(why(b, 'Big')) && /“Big” gives 5h/.test(why(b, 'Piece')), why(b, 'Big') + ' | ' + why(b, 'Piece'));
  ok(/20m of 1h 20m, split over its days/.test(why(b, 'Four days')) && /shared by 2/.test(why(b, 'Shared')) && /its parent's date/.test(why(b, 'Sub')) && /no time set/.test(why(b, 'No time')), 'dates and times in words');
  ok(/put aside/.test(why(b, 'Put aside')) && /done for today/.test(why(b, 'Resting')) && /no date/.test(why(b, 'Undated')) && /other days/.test(why(b, 'Far')) && /^Finished: ⏱ 15m/.test(why(b, 'Closed')), 'left out, and why: ' + ['Put aside', 'Resting', 'Undated', 'Far', 'Closed'].map(x => why(b, x)).join(' | '));
  await A.click('.why-rules summary'); ok(/due date, start date, repeat days, status, assigned people and time estimate/.test(await A.innerText('.why-rules')), 'the fields used'); await shot(A, 't244-rules');
  ok(await A.evaluate(() => { const m = document.querySelector('#pick-backdrop .modal'); return m.scrollWidth <= m.clientWidth + 1; }), 'fits the phone');
  await A.evaluate(() => document.querySelectorAll('.why-part').forEach(d => { d.open = true; }));
  // A row opens its task on top; closing brings the Team tab back
  await A.click('.why-row[data-task="Late"]'); await wait(400); ok(await A.isVisible('.tbx-frame') && /Late/.test(await A.innerText('body')), 'opens the task'); await shot(A, 't244-task'); await A.click('.tbx-close'); await wait(300); ok(await A.isVisible('#team-page .wl-card'), 'back in the Team tab');
  for (const range of ['today', 'tomorrow', 'week', 'yesterday']) for (const key of ['', ua, ub, '__none']) {
    await team(A, range); const at = A.locator(`#team-page [data-why="${key}"]`); if (!(await at.count())) continue;
    const t = flat(await at.evaluate(e => e.closest('.wl-card, .team-card').innerText)), m = t.match(/(\d+) to go · ((?:\d+h ?)?(?:\d+m)?)/); await at.click(); await wait(150); const x = await box(A), s = x.sum.match(/^(\d+) to go · (\S+(?: \d+m)?)/);
    ok(+s[1] === counted(x) && Math.abs(mins(s[2]) - adds(x)) <= 2 && (!m || (m[1] === s[1] && m[2].trim() === s[2].trim())), `${range} ${key ? (key === ua ? 'mine' : key === ub ? 'theirs' : 'nobody') : 'team'}: ${x.sum} | ${counted(x)} ${adds(x)} | ${t.slice(0, 90)}`); await close(A);
  }
  // Execute
  const open = async (p, id) => { await p.click('#mode-execute'); await wait(150); await p.evaluate((n) => [...document.querySelectorAll('#views-bar .view-chip')].find(x => x.textContent.includes(n)).click(), id); await wait(300); await p.evaluate((u) => { window.TreeFlowApp.getState().personFilter = u; window.TreeFlowApp.render(); }, ua); await wait(250); };
  await open(A, 'days'); const total = flat(await A.innerText('#view-total')).replace(/^Today: /, ''); await A.click('#view-total'); await wait(200); b = await box(A); await shot(A, 't244-total');
  ok(total === `7 tasks · 7h 5m left` && counted(b) === 7 && adds(b) === 425, 'the total: the same: ' + total + ' | ' + counted(b) + ' ' + adds(b));
  ok(/hidden in its group, still counted/.test(why(b, 'To discuss')) && /put aside/.test(why(b, 'Put aside')) && /other days/.test(why(b, 'Far')), why(b, 'To discuss'));
  await A.click('#pick-backdrop :text("Choose what counts, and who sees it")'); await wait(200); ok(await A.locator('#pick-backdrop .group-switch').count() > 0, 'the owner gets to the switches'); await A.locator('#pick-backdrop .group-switch', { hasText: /^\s*Today/ }).click(); await wait(200); await close(A);
  await A.click('#view-total'); await wait(200); b = await box(A); ok(/group “Today” is left out of the total/.test(why(b, 'No time')), 'a group left out: ' + why(b, 'No time')); await close(A);
  // The group's header, in any view, counts what is hidden in it; its menu says how
  const head = (p, n) => p.locator('#task-output .group-section', { has: p.locator('.group-header', { hasText: n }) }).first();
  ok(/Overdue 1h 35m 3/.test(flat(await head(A, 'Overdue').locator('.group-header').first().innerText())), flat(await head(A, 'Overdue').locator('.group-header').first().innerText()));
  await head(A, 'Overdue').locator('.group-menu-btn').first().click(); await wait(200); await A.click('#group-why'); await wait(200); b = await box(A); await shot(A, 't244-group'); ok(/^Overdue/.test(b.title) && counted(b) === 3 && adds(b) === 95, b.title + ' ' + b.sum); await close(A);
  await open(A, 'tags'); const first = flat((await A.locator('#task-output .group-header').allInnerTexts()).join(' | ')), all = flat(await A.textContent('#view-total [data-total="all"]')).replace('🔒', '').replace(/^[^:]*: /, ''); await A.click('#view-total'); await wait(200); await A.click('[data-days="all"]'); await wait(200); b = await box(A);
  ok(/hidden in its group, still counted/.test(why(b, 'To discuss')) && counted(b) === parseInt(all) && first.includes(' ' + parseInt(all)) && Math.abs(adds(b) - mins(all.split(' · ')[1])) <= 1, `another view: ${first} | ${all} | ${counted(b)} ${adds(b)}`); await close(A);
  // The people list says how, and a member can read all of it
  await A.click('#person-filter-chip'); await wait(200); await A.click("#pick-backdrop :text(\"How it's counted\")"); await wait(200); ok(/overdue, due today, or running today/.test(await A.innerText('#pick-backdrop')), 'from the people list'); await shot(A, 't244-people'); await close(A);
  await team(B, 'today'); await B.click(`#team-page [data-why="${ub}"]`); await wait(200); ok(/to go/.test((await box(B)).sum), 'a member too: ' + (await box(B)).sum); await close(B);
  await A.setViewportSize({ width: 1280, height: 800 }); await team(A, 'today'); await shot(A, 't244-wide-cards'); await A.click(`#team-page [data-why="${ua}"]`); await wait(200); await shot(A, 't244-wide');
  ok(await A.evaluate(() => { const r = document.querySelector('#pick-backdrop .modal').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width < 800; }), 'fits the computer');
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
