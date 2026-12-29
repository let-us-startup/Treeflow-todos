#!/bin/bash
# Makes the preview page (personal mode, one file) and tries it out: tools/check/preview.sh <file.html> [title]
[ -n "$1" ] || { echo "Which file?"; exit 1; }
OUT="$(realpath -m "$1")"; TITLE="${2:-TreeFlow}"; ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"; mkdir -p "$(dirname "$OUT")"
OUT="$OUT" TITLE="$TITLE" python3 - <<'PY'
import re, os, html
s = re.sub(r'\s*<script data-pwa>.*?</script>', '', open('public/index.html').read(), flags=re.S); out = []
for l in s.split('\n'):
    t = l.strip()
    if 'data-pwa' in l or t.lower().startswith('<!doctype') or re.match(r'</?(html|head|body)\b', t) or t.startswith(('<meta', '<!-- PWA', '<title>')): continue
    out.append(l)
head = open('tools/check/preview-head.html').read()
assert '<title>TreeFlow</title>' in head
open(os.environ['OUT'], 'w').write(head.replace('<title>TreeFlow</title>', '<title>' + html.escape(os.environ['TITLE']) + '</title>') + '\n'.join(out) + '\n</body></html>\n')
PY
[ $? = 0 ] && OUT="$OUT" timeout 40 node -e "
const { chromium, devices } = require('playwright');
(async () => { const b = await chromium.launch(), p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage(), errors = []; p.on('pageerror', x => errors.push(x.message));
  await p.goto('file://' + process.env.OUT); await p.waitForTimeout(400); const rows = () => p.\$\$eval('.task-row', r => r.length), n = await rows();
  await p.tap('#fab-add-task'); await p.fill('#task-title-input', 'x1'); await p.tap('#btn-save-task'); await p.waitForTimeout(300);
  const ok = await rows() === n + 1 && !errors.length; console.log(ok ? 'preview works' : 'PREVIEW IS BROKEN', await p.title(), errors); await b.close(); process.exit(ok ? 0 : 1); })()"
