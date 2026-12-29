#!/bin/bash
# Overnight work (rules: tools/check/NIGHT.md). Never touches main.
#   night.sh start <task-name>     a new branch from the live version, in a folder of its own (prints it)
#   night.sh save "<message>"      in that folder: commits, and pushes only that branch
#   night.sh main                  is main still what it was when the night started?
set -e; CALLED="$PWD"; . "$(dirname "$0")/env.sh"; MARK="$W/main-was"
case "$1" in
  start) [[ "$2" =~ ^[a-z0-9-]+$ ]] || { echo "The name: small letters, digits and -"; exit 1; }
    git fetch -q origin main; [ -n "$(find "$MARK" -mmin -720 2>/dev/null)" ] || git rev-parse origin/main > "$MARK"
    B="night/$(date +%F)-$2"; D="$W/night/$(date +%F)-$2"; git worktree add -q -b "$B" "$D" origin/main; echo "$D" ;;
  save) cd "$(git -C "$CALLED" rev-parse --show-toplevel)"; B=$(git branch --show-current); [[ "$B" == night/* ]] || { echo "Not a night branch: '$B'. Nothing was saved."; exit 1; }
    [ -n "$2" ] || { echo "Which message?"; exit 1; }
    python3 "$HERE/stamp.py" public/index.html; git add -A; git commit -qm "$2"; git push ${DRY:+--dry-run} -q origin "HEAD:refs/heads/$B"; echo "saved on $B: $(git rev-parse --short HEAD)" ;;
  main) git fetch -q origin main; [ -f "$MARK" ] || { echo "no night was started"; exit 1; }
    if [ "$(git rev-parse origin/main)" = "$(cat "$MARK")" ]; then echo "main is unchanged"; else echo "MAIN HAS CHANGED:"; git log --format='%h %an %ad %s' "$(cat "$MARK")..origin/main"; exit 1; fi ;;
  *) sed -n 2,5p "$0"; exit 1 ;;
esac
