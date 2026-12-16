// Creating a tag from the task sheet's Tags panel on the team site: it stays, and the other person gets it.
const { chromium } = require('playwright');
const { ok, wait, until, twoPeople, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser);
  const tagNames = (p) => p.evaluate(() => window.TreeFlowApp.getState().tagGroups.flatMap(g => (g.tags || []).map(t => g.name + '/' + t.name)));
  console.log('start tags:', (await tagNames(A)).join(', '));
  await A.tap('#fab-add-task'); await wait(250);
  await A.fill('#task-title-input', 'Tagged');
  await A.tap('#sheet-tags-chip'); await wait(200);
  await A.fill('#group-options .tag-search', 'Feature 2');
  await wait(100);
  ok(await A.isVisible('#group-options .tag-create-btn'), 'Create button shown');
  console.log('group select:', await A.$$eval('#group-options .tag-group-select option', o => o.map(x => x.textContent)));
  await A.tap('#group-options .tag-create-btn'); await wait(300);
  console.log('after create:', (await tagNames(A)).join(', '));
  ok((await tagNames(A)).some(n => n.endsWith('/Feature 2')), 'tag created');
  await wait(2500);
  ok((await tagNames(A)).some(n => n.endsWith('/Feature 2')), 'still there 2.5s later');
  ok(await until(async () => (await tagNames(B)).some(n => n.endsWith('/Feature 2'))), 'other person receives it');
  await A.tap('#btn-save-task'); await wait(400);
  ok(await A.evaluate(() => { const st = window.TreeFlowApp.getState(); const t = st.tasks.find(x => x.title === 'Tagged'); const ids = st.tagGroups.flatMap(g => g.tags.map(t => t.id)); return t && t.tagIds.length === 1 && ids.includes(t.tagIds[0]); }), 'task saved with the new tag');
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
