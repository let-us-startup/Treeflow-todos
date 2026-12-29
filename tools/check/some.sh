#!/bin/bash
# The given tests, side by side: tools/check/some.sh tests/t100.js tests/team/t173-files.js   (a team test takes 20-100 s)
. "$(dirname "$0")/env.sh"; i=0
for t in "$@"; do n=$(basename "$t" .js); o="$W/p-$n.txt"
  if [[ $t == *team/* ]]; then (sleep $((i*2)); unshare -n bash -c "python3 '$HERE/lo.py'; timeout 165 bash tests/team/run.sh '$t'" > "$o" 2>&1; echo "exit $?" >> "$o") & i=$((i+1))
  else (timeout 100 node "$t" > "$o" 2>&1; echo "exit $?" >> "$o") & fi
done; wait; bad=0
for t in "$@"; do o="$W/p-$(basename "$t" .js).txt"
  if grep -q '^exit 0' "$o" && ! grep -qE '^FAIL|✗' "$o"; then echo "ok   $t"; else bad=1; echo "BAD  $t"; grep -E '^FAIL|✗|Error:|waiting for' "$o" | cut -c1-400 | head -8; fi; done
exit $bad
