// Pasting into the description keeps line breaks and lists, even when only the HTML copy has them.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.tap('#fab-add-task'); await p.waitForTimeout(250);
  const paste = (html, plain, keep) => p.evaluate(({ html, plain, keep }) => {
    const ta = document.getElementById('task-desc-input'); if (!keep) ta.value = ''; ta.focus();
    const dt = new DataTransfer(); if (html) dt.setData('text/html', html); dt.setData('text/plain', plain);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    const handled = !ta.dispatchEvent(ev);
    return { handled, value: ta.value, h: ta.style.height };
  }, { html, plain, keep });
  // Notes-style: one <div> per line, plain copy flattened
  let r = await paste('<div>Buy milk</div><div>Call Sam</div><div><br></div><div>Then rest</div>', 'Buy milk Call Sam Then rest');
  ok(r.value === 'Buy milk\nCall Sam\n\nThen rest', 'div lines kept: ' + JSON.stringify(r.value));
  // web list
  r = await paste('<p>Steps:</p><ol><li>Open <b>app</b></li><li>Tap <a href="https://x.io/a">here</a></li></ol><ul><li>one<ul><li>nested</li></ul></li></ul>', 'Steps: Open app Tap here one nested');
  ok(r.value === 'Steps:\n\n1. Open app\n2. Tap here (https://x.io/a)\n\n• one\n  • nested', 'lists kept: ' + JSON.stringify(r.value));
  // plain text with line breaks: browser pastes it as is
  r = await paste('', 'line one\nline two');
  ok(!r.handled, 'plain multi-line text left to the browser');
  // HTML that adds nothing over a good plain copy: browser pastes plain
  r = await paste('<span>a</span><br><span>b</span>', 'a\nb');
  ok(!r.handled, 'good plain copy used as is');
  // Windows line endings get cleaned
  r = await paste('', 'x\r\ny');
  ok(r.value === 'x\ny', 'CRLF cleaned: ' + JSON.stringify(r.value));
  // pasting in the middle keeps the rest
  await p.evaluate(() => { const ta = document.getElementById('task-desc-input'); ta.value = 'AB'; ta.setSelectionRange(1, 1); });
  r = await paste('<div>1</div><div>2</div>', '1 2', true);
  ok(r.value === 'A1\n2B', 'inserted at cursor: ' + JSON.stringify(r.value));
  // saved with line breaks and shown with them
  await p.fill('#task-title-input', 'Pasted');
  await paste('<div>Buy milk</div><div>Call Sam</div>', 'Buy milk Call Sam');
  await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  const d = await p.evaluate(() => window.TreeFlowApp.getState().tasks.find(t => t.title === 'Pasted').description);
  ok(d === 'Buy milk\nCall Sam', 'saved with line break');
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
