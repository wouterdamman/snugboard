#!/bin/bash
# check-private.sh: stop commits that contain terms from the sponsor's private
# blocklist, or that stage anything under docs/private/. Only paths, 'file #n'
# and line numbers are printed, never matched text or terms.
#
# The matching is in check_private.py (Python 3 standard library). This wrapper
# keeps the CLI that the hooks and install-hooks.sh call.
#
# Usage:
#   check-private.sh staged [--require]         staged file names and staged content
#   check-private.sh message FILE [--require]   a commit message file ('#' lines ignored)
#
# Blocklist: $SNUGBOARD_BLOCKLIST if set, else docs/private/blocklist.txt in the
# main checkout (git-ignored, never committed). See scripts/README.md.
#
# Exit codes: 0 clean (or list missing without --require),
#             1 hit (or list missing with --require, or a path under docs/private/),
#             2 usage error, not in a git repo, or unusable list or input (fail closed).
set -u

HERE=$(cd "$(dirname "$0")" && pwd) || exit 2
PY="$HERE/check_private.py"

if [ ! -f "$PY" ]; then
  echo "check-private: check_private.py not found, check not run" >&2
  exit 2
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "check-private: python3 not found, check not run" >&2
  exit 2
fi

exec python3 -I "$PY" "$@"
