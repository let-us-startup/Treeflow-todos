#!/bin/bash
# Used by .github/workflows/night-test.yml: one open issue while the night test fails, closed when all is good again.
#   night-issue.sh failed | passed      (reads /tmp/full.txt; RAN = how the test step ended; DRY=1 only prints)
set -e; T="Night test failed"; OUT="${OUT:-/tmp/full.txt}"; GH="gh"; [ -z "$DRY" ] || GH="echo gh"
open=$([ -n "$DRY" ] || gh issue list --state open --author "app/github-actions" --search "\"$T\" in:title" --json number --jq '.[0].number // empty')
if [ "$1" = passed ]; then [ -z "$open" ] || $GH issue close "$open" --comment "All tests passed again: $RUN"; exit 0; fi
B=$(mktemp)
{ if [ "$RAN" = skipped ]; then echo "The tests could not start, so nothing was checked tonight. This is usually a problem at GitHub, not in TreeFlow."
  else echo "Something in TreeFlow did not pass the night test, also when it was tried again alone. TreeFlow itself was not changed."; fi
  echo; echo "**What to do:** tell Claude \"the night test failed, find out why and fix it\"."
  if [ -s "$OUT" ]; then echo; echo '~~~~'; tail -c 6000 "$OUT"; echo '~~~~'; fi
  echo; echo "Version tested: $(git log -1 --format='%h %s')"; echo "Full result: $RUN"; } > "$B"
if [ -n "$open" ]; then $GH issue comment "$open" --body-file "$B"; else $GH issue create --title "$T, $(TZ=Asia/Kolkata date '+%-d %B')" --assignee CvamKr --body-file "$B"; fi
[ -z "$DRY" ] || cat "$B"
