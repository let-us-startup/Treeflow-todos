// Two functions with one name in the app: the later one silently replaces the first (it broke video uploads once). None may share a name.
const fs = require('fs'), path = require('path');
let bad = 0;
for (const [f, gap] of [['index.html', 6], ['team.js', 0]]) { // gap: how far in the app's own functions stand
  const seen = new Set(), twice = [];
  for (const [, n] of fs.readFileSync(path.resolve(__dirname, '../public/' + f), 'utf8').matchAll(new RegExp(`^ {${gap}}(?:async )?function (\\w+)\\(`, 'gm'))) { if (seen.has(n)) twice.push(n); seen.add(n); }
  console.log(`${twice.length ? 'FAIL' : 'PASS'} ${f}: ${seen.size} functions ${twice}`); bad += twice.length;
}
console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
