// The person filter chip is in the top bar in every view: Plan, each Execute view, Recent.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const ua = await uidOf(A), ub = await uidOf(B);
  await local(A, `const n = Date.now(); st.tasks.push({ id: 'X', title: 'Ship invoices', parentId: null, completed: false, tagIds: [], createdAt: n, dueDate: '2026-12-20', assigneeUid: a[1] });`, [ua, ub]);
  await until(async () => (await B.evaluate(() => window.TreeFlowApp.getState().tasks.length)) >= 1);
  const vis = (p) => p.evaluate(() => { const c = document.getElementById('person-filter-chip'); const r = c.getBoundingClientRect(); return !c.hidden && c.offsetParent !== null && r.width > 0 && r.right <= window.innerWidth + 1; });
  for (const P of [A, B]) {
    const who = P === A ? 'owner' : 'developer';
    for (const mode of ['plan', 'execute', 'recent']) {
      await P.tap(`#top-modes [data-mode="${mode}"]`); await wait(250);
      if (mode === 'execute') {
        const n = await P.locator('#views-bar .view-chip').count();
        for (let i = 0; i < n; i++) {
          await P.locator('#views-bar .view-chip').nth(i).tap(); await wait(250);
          const name = await P.locator('#views-bar .view-chip').nth(i).evaluate(e => e.firstChild.textContent.trim());
          ok(await vis(P), `${who}: chip in Execute › ${name}`);
          if (i === 0 && P === B) await shot(P, 'team-chip-execute');
        }
      } else ok(await vis(P), `${who}: chip in ${mode}`);
    }
  }
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
