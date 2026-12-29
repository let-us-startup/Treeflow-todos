// References: links and files to look at first, in a group of their own above the attachments.
const { chromium } = require('playwright');
const { ok, wait, until, local, shot, twoPeople, done } = require('./helpers');
(async () => {
  const { serve, log, store } = await require('./video-server')();
  const browser = await chromium.launch(), { A, B } = await twoPeople(browser);
  await local(A, `['Pay', 'Plain'].forEach((t, i) => st.tasks.push({ id: t, title: t, parentId: null, completed: false, tagIds: [], createdAt: i + 1, updatedAt: 1, order: i }));`);
  await until(() => B.evaluate(() => window.TreeFlowApp.getState().tasks.length === 2));
  for (const p of [A, B]) { await p.context().route(/\/api\/(video|file)/, serve); await p.reload(); await until(() => p.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); }
  const go = async (p, id) => { await p.evaluate((id) => { const s = window.TreeFlowApp.getState(); s.focusedTaskId = id; window.TreeFlowApp.render(); }, id); await wait(250); };
  const files = (p, id) => p.evaluate((id) => (window.TreeFlowApp.getState().tasks.find(t => t.id === id) || {}).files || [], id), F = (name, mimeType, s) => ({ name, mimeType, buffer: Buffer.from(s) });
  const card = async (p, sel = '.focused-root-card .files-card') => (await p.locator(sel).count()) ? (await p.innerText(sel)).replace(/\s+/g, ' ').trim() : '', item = (p, t) => p.locator('#pick-backdrop.open .pick-item', { hasText: t }).first();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const ref = async (p, chip) => { await until(() => p.locator(chip).count()); await p.locator(chip).first().tap(); await wait(250); await item(p, 'Reference').tap(); await p.waitForSelector('#ref-backdrop.open input'); await wait(100); };
  const CHIP = '.focused-root-chips [data-quick="attach"]', IN = '#ref-backdrop input', choose = async (p, list) => { const c = p.waitForEvent('filechooser'); await p.tap('#ref-backdrop .ref-file'); await (await c).setFiles(list); };
  // A link, by a teammate
  await go(B, 'Pay'); await until(() => B.locator(CHIP).count()); await B.locator(CHIP).tap(); await wait(250); ok(/Reference\s*A link or file to follow/.test(await B.innerText('#pick-backdrop.open')), 'Attach has Reference'); await shot(B, 'ref-1'); await item(B, 'Reference').tap(); await wait(250); await shot(B, 'ref-2');
  await B.tap('#ref-backdrop .btn-primary'); ok(/Paste a link first/.test(await B.innerText('.ref-error')), 'empty'); await B.fill(IN, 'not a link'); await B.press(IN, 'Enter'); ok(/isn't a link/.test(await B.innerText('.ref-error')) && !(await files(B, 'Pay')).length, 'not a link'); await B.fill(IN, 'javascript:alert(1)'); await B.press(IN, 'Enter'); ok(!(await files(B, 'Pay')).length, 'nothing that could run');
  await B.fill(IN, 'stripe.com/checkout'); await B.press(IN, 'Enter'); await wait(300);
  ok(await until(async () => await card(A.locator ? B : B) === 'References · 1 🔗 stripe.com/checkout ⋯') && !(await B.isVisible('#ref-backdrop.open')), 'added: ' + await card(B));
  await go(A, 'Pay'); ok(await until(async () => /References · 1 🔗 stripe.com\/checkout/.test(await card(A))) && (await files(A, 'Pay'))[0].url === 'https://stripe.com/checkout', 'the owner sees it');
  await A.context().route('https://stripe.com/**', r => r.fulfill({ contentType: 'text/html', body: 'pay' })); const pop = A.context().waitForEvent('page'); await A.locator('.file-open').first().tap(); const page = await pop; await until(async () => /stripe/.test(page.url())); ok(page.url() === 'https://stripe.com/checkout', 'a tap opens it'); await page.close();
  await ref(A, CHIP); await A.fill(IN, 'https://stripe.com/checkout'); await A.press(IN, 'Enter'); await wait(300); ok((await files(A, 'Pay')).length === 1, 'the same link only once');
  // Files: a reference photo, a plain attachment
  await ref(A, CHIP); await choose(A, [F('Look.png', 'image/png', png)]); ok(await until(async () => { const f = await files(A, 'Pay'); return f.length === 2 && f[1].ref && !f[1].up; }, 12000), 'a photo as a reference, uploaded');
  await A.locator(CHIP).tap(); await wait(250); { const c = A.waitForEvent('filechooser'); await item(A, 'Photo or file').tap(); await (await c).setFiles([F('invoice.pdf', 'application/pdf', '%PDF-1.4 hello')]); }
  ok(await until(async () => { const f = await files(A, 'Pay'); return f.length === 3 && !f[2].up && !f[2].ref; }, 12000) && /^References · 2 .*Attachments · 1 📄 invoice.pdf/.test(await card(A)), 'two groups: ' + await card(A)); await shot(A, 'ref-3');
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
  // Marking, by either
  await until(async () => (await files(B, 'Pay')).length === 3 && !(await files(B, 'Pay'))[2].up); await wait(300); await B.locator('.file-row:has-text("invoice.pdf") .file-more').tap(); await wait(250); await item(B, 'Mark as reference').tap(); ok(await until(async () => /^References · 3/.test(await card(A)) && !/Attachments/.test(await card(A))), 'Mark as reference: ' + await card(A));
  await A.locator('.file-row:has-text("invoice.pdf") .file-more').tap(); await wait(250); await item(A, 'Not a reference').tap(); ok(await until(async () => /Attachments · 1 📄 invoice.pdf/.test(await card(B))), 'and back');
  // Deleting a link: who added it, or the owner
  const n = log.length; await A.locator('.file-row:has-text("stripe") .file-more').tap(); await wait(250); ok(/Copy link/.test(await A.innerText('#pick-backdrop.open')) && !/Mark as|Download/.test(await A.innerText('#pick-backdrop.open')) && /Added by Dev/.test(await A.innerText('#pick-backdrop.open')), 'a link has its own menu'); await item(A, 'Delete').tap(); await wait(250); await item(A, 'Delete the link').tap();
  ok(await until(async () => (await files(B, 'Pay')).length === 2), 'deleted for all'); await wait(300); ok(!log.slice(n).some(l => /DELETE/.test(l)), 'nothing asked of the server'); await until(async () => /^References · 1/.test(await card(B)));
  await B.locator('.file-row:has-text("invoice") .file-more').tap(); await wait(250); ok(!/Delete/.test(await B.innerText('#pick-backdrop.open')), "not someone else's"); await B.click('#pick-backdrop [aria-label="Close"]');
  // A new task: both kinds, kept through a reload
  await go(A, null); await A.evaluate(() => document.querySelector('.fab-add').click()); await wait(350); const BOX = '#sheet-files';
  await ref(A, '#sheet-attach-chip'); await A.fill(IN, 'https://www.figma.com/file/abc'); await A.press(IN, 'Enter'); await wait(250); await ref(A, '#sheet-attach-chip'); await choose(A, [F('Guide.txt', 'text/plain', 'read me')]); await wait(300);
  await A.locator('#sheet-attach-chip').tap(); await wait(250); { const c = A.waitForEvent('filechooser'); await item(A, 'Photo or file').tap(); await (await c).setFiles([F('Data.csv', 'text/csv', 'a,b')]); } await wait(300);
  const want = /^References · 2 🔗 figma.com\/file\/abc ✕ 📄 Guide.txt New file 1 KB ✕ Attachments · 1 📊 Data.csv/; ok(want.test(await card(A, BOX)), 'in the Add Task box: ' + await card(A, BOX)); await shot(A, 'ref-4');
  await A.reload(); await until(() => A.evaluate(() => window.__tfTeam && window.__tfTeam.ready), 15000); await wait(700); await A.evaluate(() => { if (!document.getElementById('task-sheet').classList.contains('open')) document.querySelector('.fab-add').click(); }); ok(await until(async () => want.test(await card(A, BOX))), 'kept after a reload: ' + await card(A, BOX));
  await A.fill('#task-title-input', 'New one'); await A.tap('#btn-save-task'); const id = await until(() => B.evaluate(() => (window.TreeFlowApp.getState().tasks.find(t => t.title === 'New one') || {}).id));
  ok(await until(async () => { const f = await files(B, id); return f.length === 3 && f.every(x => !x.up) && f.map(x => x.name + ':' + !!x.ref).sort().join() === 'Data.csv:false,Guide.txt:true,figma.com/file/abc:true'; }, 12000), 'created with them: ' + JSON.stringify((await files(B, id)).map(f => [f.name, f.ref])));
  await go(B, 'Plain'); ok(await card(B) === '', 'a task without them looks as before');
  await done(A, B);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
