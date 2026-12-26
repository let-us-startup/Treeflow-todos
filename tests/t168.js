// The site's helper for link previews (worker/preview.js), against made-up sites.
const fs = require('fs'), path = require('path');
(async () => {
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const w = await import('data:text/javascript;base64,' + fs.readFileSync(path.resolve(__dirname, '../worker/preview.js')).toString('base64'));
  const html = (b, x = {}) => new Response(b, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...x } }), to = (l) => new Response(null, { status: 302, headers: { Location: l } });
  const asked = [], png = new Uint8Array([137, 80, 78, 71]);
  const sites = {
    'https://news.example.com/a': () => html(`<title>x</title><meta content="Tom &amp; Jerry&#39;s &#x2014; it's &quot;on&quot;" property='og:title'><meta property="og:site_name" content="News"><meta property="og:image" content="/pic.png">`),
    'https://news.example.com/pic.png': () => new Response(png, { headers: { 'Content-Type': 'image/png' } }),
    'https://short.example.com/x': () => to('https://news.example.com/a'),
    'https://plain.example.com/': () => html('<head><title>\n Just a  title </title>'),
    'https://insta.example.com/share/1': () => to('/accounts/login/?next=1'), 'https://insta.example.com/accounts/login/?next=1': () => html('<title>Login</title>'),
    'https://same.example.com/': () => html('<title>Same</title><meta property="og:site_name" content="Same">'),
    'https://inside.example.com/': () => to('http://169.254.169.254/latest'), 'https://pdf.example.com/': () => new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } }),
    'https://svg.example.com/': () => html('<title>S</title><meta property="og:image" content="https://svg.example.com/x.svg">'), 'https://svg.example.com/x.svg': () => new Response('<svg onload="alert(1)"/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
    'https://gone.example.com/': () => new Response('no', { status: 403, headers: { 'Content-Type': 'text/html' } }),
  };
  globalThis.fetch = async (u) => { asked.push(String(u)); if (String(u).startsWith('https://www.youtube.com/oembed')) return Response.json({ title: 'A video', thumbnail_url: 'https://i.example.com/v.jpg' }); const f = sites[u]; if (!f) throw new Error('unknown ' + u); return f(); };
  const env = { ASSETS: { fetch: async () => new Response('static') } }, go = (p, h = { 'Sec-Fetch-Site': 'same-origin' }) => w.default.fetch(new Request('https://app.example.org' + p, { headers: h }), env, { waitUntil() {} });
  const info = async (l) => (await go('/api/preview/' + encodeURIComponent(l))).json();
  const a = await info('https://news.example.com/a'); ok(a.ok && a.title === `Tom & Jerry's — it's "on"` && a.site === 'News' && a.image === true, 'title, site, picture: ' + JSON.stringify(a));
  ok((await info('https://short.example.com/x')).title === a.title, 'follows a short link'); ok((await info('https://plain.example.com/')).title === 'Just a title', 'falls back to the page title');
  ok(!(await info('https://insta.example.com/share/1')).ok, 'a login page is not a preview'); ok(!(await info('https://same.example.com/')).ok, 'nor is just the site name'); ok(!(await info('https://pdf.example.com/')).ok && !(await info('https://gone.example.com/')).ok, 'nor a file or an error');
  const y = await info('https://youtu.be/abc?t=5'); ok(y.title === 'A video' && y.site === 'YouTube' && y.image, 'YouTube');
  const n = asked.length; for (const bad of ['http://127.0.0.1/', 'http://10.0.0.1/x', 'http://localhost/', 'http://[::1]/', 'http://2130706433/', 'https://a.example.com:8080/', 'https://u:p@a.example.com/', 'file:///etc/passwd', 'https://app.example.org/', 'http://db.internal/', 'nonsense']) if ((await go('/api/preview/' + encodeURIComponent(bad))).status !== 400) ok(false, 'should refuse ' + bad); ok(asked.length === n, 'never asks a local or odd address');
  ok(!(await info('https://inside.example.com/')).ok && !asked.some(x => x.includes('169.254')), 'nor one it is sent on to');
  const im = await go('/api/preview-image/' + encodeURIComponent('https://news.example.com/a')); ok(im.status === 200 && im.headers.get('content-type') === 'image/png' && (await im.arrayBuffer()).byteLength === 4, 'the picture'); ok((await go('/api/preview-image/' + encodeURIComponent('https://svg.example.com/'))).status === 404, 'pictures only, no SVG');
  ok((await go('/api/preview/' + encodeURIComponent('https://news.example.com/a'), { 'Sec-Fetch-Site': 'cross-site' })).status === 403 && (await go('/api/preview/x', {})).status === 403, 'only for the app itself'); ok(await (await go('/index.html')).text() === 'static' && (await go('/api/other')).status === 404, 'the rest is the site');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
