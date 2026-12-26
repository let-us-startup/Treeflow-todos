// The opened task's card: who it's for, from its parent too, and assigning right there.
const { chromium } = require('playwright');
const { ok, wait, until, local, uidOf, twoPeople, shot, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const b = await uidOf(B);
  await local(A, `[['Features', null, a], ['Timer', 'Features', null], ['Free', null, null]].forEach(([t, parentId, who], i) => st.tasks.push({ id: t, title: t, parentId, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i, ...(who ? { assigneeUid: who } : {}) }));`, b);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 3));
  const go = async (p, id) => { await p.evaluate((id) => { window.TreeFlowApp.getState().focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(200); }, chip = (p) => p.locator('.focused-root-chips .assign-chip');
  await go(A, 'Features'); ok(/Dev/.test(await chip(A).innerText()) && !/inherited/.test(await chip(A).getAttribute('class')), 'its person: ' + await chip(A).innerText());
  await go(A, 'Timer'); ok(/Dev/.test(await chip(A).innerText()) && /inherited/.test(await chip(A).getAttribute('class')), 'from the parent: dimmed'); await shot(A, 'card-chips');
  await go(A, 'Free'); ok(/＋/.test(await chip(A).innerText()), 'nobody yet: +'); await chip(A).tap(); await wait(300); await A.locator('.modal-backdrop.open .pick-item, .modal-backdrop.open button').filter({ hasText: 'Dev' }).first().tap(); await wait(300);
  const close = A.locator('.modal-backdrop.open button').filter({ hasText: /^(Done|Assign|Save)/ }); if (await close.count()) await close.first().tap();
  ok(await until(() => B.evaluate((b) => { const t = window.TreeFlowApp.getState().tasks.find(t => t.id === 'Free'); return t.assigneeUid === b || (t.assigneeUids || []).includes(b); }, b)), 'assigned right on the card'); await wait(200); ok(/Dev/.test(await chip(A).innerText()), 'and shown there');
  await go(B, 'Free'); ok(/Me/.test(await chip(B).innerText()), 'the other person sees it as theirs');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
