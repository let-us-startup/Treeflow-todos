#!/bin/bash
# Every test (about 9 minutes; don't change public/ meanwhile). The last line says ALL GOOD or NOT GOOD.
# Run it in the background: tools/check/full.sh > full.txt 2>&1 &
. "$(dirname "$0")/env.sh"; t0=$(date +%s); rm -f "$W"/team-*.txt "$W"/bad.txt; ALONE=tests/team/t172-video-background.js
for g in 0 1 2; do # the team tests in 3 groups, each in its own network namespace (its own emulators)
  L=$(ls tests/team/t*.js | grep -v "$ALONE" | awk "NR%3==$g" | tr '\n' ' ')
  (sleep $((g*3)); unshare -n bash -c "python3 '$HERE/lo.py'; timeout 2400 bash tests/team/run.sh $L" > "$W/team-$g.txt" 2>&1) &
done
(timeout 170 bash tests/team/run.sh $ALONE > "$W/team-3.txt" 2>&1) & # its browser has to think that it is online
one() { out=$(timeout 100 node "$1" 2>&1); if [ $? -ne 0 ] || echo "$out" | grep -qE "FAIL|✗"; then echo "BAD $1"; echo "$out" | grep -E "FAIL|✗|Error|\.js:[0-9]+:" | grep -v node_modules | head -5 | cut -c1-230; fi; }
export -f one; ls tests/t*.js | grep -v /t66.js | xargs -P 3 -I{} bash -c 'one {}' > "$W/bad.txt"
wait
python3 -m http.server 8765 -d public >/dev/null 2>&1 & SRV=$!; sleep 1; one tests/t66.js >> "$W/bad.txt"; kill $SRV # (needs a server)
cat "$W/bad.txt"; for f in "$W"/team-*.txt; do grep -E "^FAIL|^===|Error:" "$f" | grep -v "::1" | grep -B1 "^FAIL\|Error:" | cut -c1-300; done
all=$(ls tests/team/t*.js | wc -l); good=$(cat "$W"/team-*.txt | grep -c 'ALL PASSED'); bad=$(grep -c '^BAD' "$W/bad.txt")
echo "personal: $bad of $(ls tests/t*.js | wc -l) failed · team: $good of $all passed · $(( $(date +%s)-t0 ))s"
if [ "$bad" = 0 ] && [ "$good" = "$all" ]; then echo "ALL GOOD"; elif "$HERE/again.sh"; then echo "ALL GOOD (after a second try, see above)"; else echo "NOT GOOD"; exit 1; fi
