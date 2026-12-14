// PWA: manifest + service worker + offline reload. Needs `python3 -m http.server 8765 --directory public` running.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/?demo=1');
  const man = await p.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  console.log('manifest:', man.name, man.display, man.icons.length, 'icons');
  for (const ic of man.icons) console.log('  icon', ic.src, (await p.evaluate(u => fetch(u).then(r => r.status), ic.src)));
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await p.waitForTimeout(300);
  console.log('controlled by service worker:', await p.evaluate(() => !!navigator.serviceWorker.controller));
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('treeflow_state_v1')); s.tasks.push({ id: 'zz', title: 'Offline check', parentId: null, completed: false, tagIds: [], createdAt: Date.now(), dueDate: '' }); localStorage.setItem('treeflow_state_v1', JSON.stringify(s)); });
  await ctx.setOffline(true);
  await p.reload(); await p.waitForTimeout(400);
  console.log('offline reload title:', await p.title(), '| rows:', await p.$$eval('#task-output .task-row', r => r.length), '| has "Offline check":', await p.$$eval('.task-title-btn', e => e.some(x => x.textContent.trim() === 'Offline check')));
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
