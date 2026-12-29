// Many changes to one task, one right after the other: the team's sync must not bring back an older one in between (a later change would then lose it).
const { chromium } = require('playwright');
const { ok, wait, until, local, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch(); const { A, B } = await twoPeople(browser);
  await local(A, `['One', 'Two'].forEach((t, i) => st.tasks.push({ id: t, title: t, description: '', parentId: null, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2)); await wait(500);
  const want = Array.from({ length: 60 }, (_, i) => i).join(' ');
  const back = await A.evaluate(async () => {
    const get = (id) => window.TreeFlowApp.getState().tasks.find(t => t.id === id); let back = 0, last = '';
    for (let i = 0; i < 60; i++) {
      const t = get('One'); if (t.description !== last) back++;
      t.description = last = (t.description + ' ' + i).trim(); if (i % 4 === 0) get('Two').title = 'Two ' + i; window.__tfTeam.onLocalSave();
      await new Promise(r => setTimeout(r, (i * 7) % 45));
    }
    return back;
  });
  ok(back === 0, 'no older version came back in between: ' + back);
  const text = (p) => p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.id === 'One').description);
  ok(await until(async () => await text(B) === want, 25000), 'the other person has all of them: ' + (await text(B)).split(' ').length + ' of 60'); ok(await text(A) === want, 'and this one');
  // Someone else's change still comes through, right after mine
  await local(B, `st.tasks.find(t => t.id === 'One').title = 'Theirs';`); ok(await until(() => A.evaluate(() => window.TreeFlowApp.getState().tasks.some(t => t.title === 'Theirs'))), 'a change by someone else comes in');
  await Promise.all([local(A, `st.tasks.find(t => t.id === 'One').description = 'A';`), local(B, `st.tasks.find(t => t.id === 'One').description = 'B';`)]);
  ok(await until(async () => { const [a, b] = [await text(A), await text(B)]; return a === b && /^[AB]$/.test(a); }), 'both at once: the same for both in the end'); await wait(1500); ok(await text(A) === await text(B), 'and it stays so');
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
