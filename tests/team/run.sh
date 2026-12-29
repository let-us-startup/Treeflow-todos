#!/usr/bin/env bash
# Runs the team-mode test against the Firebase emulators.
# Needs: Java 21 (firebase-tools after 15.39.0 wants 25), and `npm i firebase@13.5.0 firebase-tools@15.39.0` in FB_DIR (defaults to tests/team/.fb).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
FB_DIR="${FB_DIR:-$HERE/.fb}"
mkdir -p "$FB_DIR"
[ -d "$FB_DIR/node_modules/firebase-tools" ] || (cd "$FB_DIR" && npm i --silent firebase@13.5.0 firebase-tools@15.39.0)
sed 's/shivam\.friendly@gmail\.com/owner@test.dev/' "$ROOT/firestore.rules" > "$FB_DIR/firestore.rules"
cat > "$FB_DIR/firebase.json" <<'JSON'
{ "firestore": { "rules": "firestore.rules" }, "emulators": { "auth": { "port": 9099 }, "firestore": { "port": 8080 }, "ui": { "enabled": false }, "singleProjectMode": true } }
JSON
python3 -m http.server 8765 --directory "$ROOT/public" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
# Each test gets fresh emulators. Pass test files to run only those.
TESTS=(); for a in "$@"; do TESTS+=("$(cd "$(dirname "$a")" && pwd)/$(basename "$a")"); done
[ ${#TESTS[@]} -gt 0 ] || TESTS=("$HERE"/t*.js)
cd "$FB_DIR"
status=0
for t in "${TESTS[@]}"; do
  echo "=== $(basename "$t")"
  FIREBASE_SDK_DIR="$FB_DIR/node_modules/firebase" npx firebase emulators:exec --only auth,firestore --project demo-treeflow \
    "node '$t'" || status=1
done
exit $status
