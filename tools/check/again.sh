#!/bin/bash
# After full.sh: what failed gets a second try, alone (a busy machine can make a test too slow). Says which ones needed it.
. "$(dirname "$0")/env.sh"; still=0
personal=$(sed -n 's/^BAD //p' "$W/bad.txt")
team=$(for f in "$W"/team-*.txt; do awk '/^=== /{if (n && !good) print n; n=$2; good=0} /ALL PASSED/{good=1} END{if (n && !good) print n}' "$f"; done)
[ "$(cat "$W"/team-*.txt | grep -c '^=== ')" = "$(ls tests/team/t*.js | wc -l)" ] || { echo "Some team tests never started"; exit 1; }
[ "$(echo $personal $team | wc -w)" -le 6 ] || { echo "Too many failed for a second try"; exit 1; }
for t in $personal; do SRV=""; [[ $t == */t66.js ]] && { python3 -m http.server 8765 -d public >/dev/null 2>&1 & SRV=$!; sleep 1; }
  "$HERE/some.sh" "$t" > "$W/again.txt" && echo "second try ok: $t" || { cat "$W/again.txt"; still=1; }; [ -z "$SRV" ] || kill $SRV; done
for t in $team; do timeout 170 bash tests/team/run.sh "tests/team/$t" > "$W/again.txt" 2>&1; grep -q 'ALL PASSED' "$W/again.txt" && echo "second try ok: team/$t" || { echo "BAD team/$t"; grep -E '^FAIL|Error:' "$W/again.txt" | cut -c1-300; still=1; }; done
exit $still
