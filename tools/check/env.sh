# Shared by the scripts here. W = where results go; FB_DIR = where the Firebase emulators are installed (500 MB, once).
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"; HERE="$ROOT/tools/check"
W="${TF_WORK:-${TMPDIR:-/tmp}/treeflow-check}"; export ROOT HERE W FB_DIR="${FB_DIR:-$(dirname "$(cd "$ROOT" && realpath "$(git rev-parse --git-common-dir)")")/tests/team/.fb}" # (one for all worktrees)
mkdir -p "$W" "$FB_DIR"; cd "$ROOT"
[ -d "$FB_DIR/node_modules/firebase-tools" ] || (cd "$FB_DIR" && npm i --silent firebase@13.5.0 firebase-tools@15.39.0)
