// A team on a desktop screen: the top row holds four tabs and the account, Team's cards sit side by side, lists have two columns.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, shot, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser); const a = await uidOf(A), d = await uidOf(B);
  await local(A, `const day = new Date().toLocaleDateString('en-CA'); let n = Date.now();
    const T = (id, title, x) => Object.assign({ id, title, parentId: null, completed: false, tagIds: [], createdAt: n--, updatedAt: n, dueDate: day, estimateMin: 30 }, x);
    st.tasks.push(T('g', 'Launch', { isGoal: true, dueDate: '' }), T('p1', 'Mine first', { parentId: 'g', assigneeUid: a.a, prioRank: 1 }), T('p2', 'Theirs', { parentId: 'g', assigneeUid: a.d }), T('p3', 'Nobody has this'))`, { a, d });
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length >= 4));
  for (const [w, h] of [[1440, 900], [820, 1100]]) {
    await A.setViewportSize({ width: w, height: h }); await wait(300);
    await A.click('#mode-team'); await wait(400); await shot(A, 'desktop-team-' + w);
    const r = await A.evaluate(() => { const b = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, cy: (r.top + r.bottom) / 2 }; };
      return { brand: b(document.querySelector('.brand')), tabs: b(document.getElementById('top-modes')), icons: b(document.querySelector('.header-actions')), cards: [...document.querySelectorAll('.wl-card:not(.team-card)')].map(b), wide: document.documentElement.scrollWidth <= innerWidth, fit: [...document.querySelectorAll('.mode-btn')].every(x => x.scrollWidth <= x.clientWidth + 1) }; });
    ok(r.brand.r < r.tabs.l && r.tabs.r < r.icons.l && Math.abs(r.tabs.cy - r.icons.cy) < 4 && r.fit, w + ': logo, four tabs and icons beside each other ' + [r.brand.r, r.tabs.l, r.tabs.r, r.icons.l].map(Math.round));
    ok(r.cards.length >= 2 && Math.abs(r.cards[0].t - r.cards[1].t) < 2 && r.cards[1].l > r.cards[0].r && r.wide, w + ': people side by side');
    await A.click('#mode-execute'); await wait(400); await shot(A, 'desktop-team-execute-' + w);
    await A.evaluate(() => { window.TreeFlowApp.getState().showPriority = true; window.TreeFlowApp.render(); });
    ok(await A.evaluate(() => !!document.querySelector('.col-side #prio-lane')) === (w > 1100) && await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ': Execute');
    await A.click('#mode-recent'); await A.click('[data-act-type="all"]'); await wait(600); await shot(A, 'desktop-team-activity-' + w); ok(await A.locator('.act-row').count() > 0, w + ': Activity');
  }
  ok(!(await B.evaluate(() => document.body.classList.contains('desk'))), 'the other person on a phone: as before');
  await browser.close(); done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
