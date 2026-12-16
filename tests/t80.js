// Service worker: the app opens from the cache (even with no server), and a new version shows an update bar.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const SRC = path.resolve(__dirname, '../public');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-sw-'));
fs.cpSync(SRC, dir, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let hits = 0;
const serve = () => http.createServer((req, res) => {
  hits++;
  let f = decodeURIComponent(req.url.split('?')[0]); if (f === '/') f = '/index.html';
  const file = path.join(dir, f);
  if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(fs.readFileSync(file));
}).listen(8771);
(async () => {
  let server = serve();
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const URL = 'http://localhost:8771/?demo=1';
  await p.goto(URL);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
  const cached = await p.evaluate(async () => (await (await caches.open('treeflow-v3')).keys()).map(r => new URL(r.url).pathname));
  ok(['/', '/team.js', '/manifest.webmanifest'].every(f => cached.includes(f)), 'app files are cached: ' + cached.join(' '));

  // No server at all: still opens, from the cache
  await new Promise(r => server.close(r)); server.closeAllConnections && server.closeAllConnections();
  const t0 = Date.now();
  await p.reload();
  await p.waitForSelector('#task-output .task-row', { timeout: 5000 });
  ok(true, `opens with the server down (${Date.now() - t0}ms to first task)`);

  // Server back with a new version: the page opens from the cache at once, then offers the update
  fs.appendFileSync(path.join(dir, 'index.html'), '\n<!-- new version -->\n');
  server = serve();
  await p.reload();
  ok(await p.isVisible('#task-output .task-row'), 'opens at once from the cache');
  const bar = await p.waitForSelector('#tf-update-bar', { timeout: 5000 }).catch(() => null);
  ok(!!bar, 'shows "a new version is ready" once the new copy has downloaded');
  if (bar) ok(/New version ready/.test(await bar.textContent()), 'bar: ' + await bar.textContent());
  await p.screenshot({ path: path.resolve(__dirname, '../screenshots/sw-update-bar.png') });
  await p.click('#tf-update-bar'); await p.waitForLoadState('load'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => new XMLSerializer().serializeToString(document).includes('new version -->')), 'tapping it loads the new version');
  ok(!(await p.$('#tf-update-bar')), 'and the bar is gone');
  await p.reload(); await p.waitForTimeout(800);
  ok(!(await p.$('#tf-update-bar')), 'no bar when nothing changed');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); } console.log('ALL PASSED'); process.exit(0);
})();
