// Renaming a team view: the owner does it for everyone; a member can only rename their own views.
const { chromium } = require('playwright');
const { ok, wait, until, local, twoPeople, lettingFilter, done } = require('./helpers');
(async () => {
  const browser = await chromium.launch();
  const { A, B } = await twoPeople(browser); await lettingFilter(A, B);
  const add = (p, id, name, scope) => local(p, `st.views.push({ ...st.views.find(v => v.id === 'view-timeline'), id: a.id, name: a.name, builtin: false, scope: a.scope });`, { id, name, scope });
  await add(A, 'tv', 'Flat', 'team'); await add(B, 'pv', 'Mine', 'personal');
  const chips = (p) => p.$$eval('#views-bar .view-chip', e => e.map(x => x.textContent.trim()).join('|'));
  const open = async (p, id) => { await p.tap('#mode-execute'); await wait(250); await p.tap(`#views-bar .view-chip[data-view-id="${id}"]`); await wait(250); await p.tap('#btn-toggle-drawer'); await wait(250); };
  const rename = async (p, name) => { await p.tap('#btn-view-rename'); await p.fill('#view-name-input', name); await p.tap('#btn-view-rename-save'); await wait(300); };
  ok(await until(() => B.evaluate(() => window.TreeFlowApp.getState().views.some(v => v.id === 'tv'))), 'team view reaches the member');
  await open(B, 'tv');
  ok(!(await B.isVisible('#btn-view-rename')), 'member: no Rename on a team view');
  await B.tap('#btn-x-drawer'); await wait(200);
  await open(A, 'tv'); await rename(A, 'Everything');
  ok(/for the whole team/.test(await A.textContent('#toast')), 'owner is told it is for the team');
  ok(await until(async () => /Everything/.test(await chips(B)) && !/Flat/.test(await chips(B))), 'member sees the new name');
  await open(B, 'pv'); await rename(B, 'My own');
  await wait(800); await B.reload();
  ok(await until(async () => { try { return /My own/.test(await chips(B)); } catch (_) { return false; } }), "member's own view renamed, kept after a reload");
  ok(!/My own/.test(await chips(A)), "the owner doesn't see it");
  await browser.close();
  done(A, B);
})().catch(e => { console.error(e); process.exit(1); });
