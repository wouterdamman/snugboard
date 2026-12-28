#!/bin/bash
# install-hooks.sh: install the private data check as git pre-commit and
# commit-msg hooks (copies). Hooks live in the common git dir, so every
# worktree of this repository gets them. Never overwrites anything.
set -u

PROG="install-hooks"
HERE=$(cd "$(dirname "$0")" && pwd) || exit 1

TOP=$(git rev-parse --show-toplevel 2>/dev/null) || {
  echo "$PROG: not inside a git repository" >&2
  exit 1
}
cd "$TOP" || exit 1

if git config --get core.hooksPath >/dev/null 2>&1; then
  echo "$PROG: core.hooksPath is set, so git ignores .git/hooks. Refusing to install; nothing changed." >&2
  exit 1
fi

HOOKDIR=$(git rev-parse --git-path hooks 2>/dev/null) || exit 1
case "$HOOKDIR" in
  /*) ;;
  *) HOOKDIR="$TOP/$HOOKDIR" ;;
esac
mkdir -p "$HOOKDIR" || exit 1

NAMES="pre-commit commit-msg"

# First pass: check everything before changing anything.
for N in $NAMES; do
  SRC="$HERE/hooks/$N"
  DST="$HOOKDIR/$N"
  [ -f "$SRC" ] || { echo "$PROG: missing $SRC" >&2; exit 1; }
  if [ -e "$DST" ] || [ -L "$DST" ]; then
    if cmp -s "$SRC" "$DST"; then
      continue
    fi
    echo "$PROG: a different $N hook already exists at $DST. Refusing to overwrite; nothing changed." >&2
    exit 1
  fi
done

# Second pass: install (noclobber, so a file that appears meanwhile is not overwritten).
for N in $NAMES; do
  SRC="$HERE/hooks/$N"
  DST="$HOOKDIR/$N"
  if [ -f "$DST" ] && cmp -s "$SRC" "$DST"; then
    echo "already installed: $DST"
    continue
  fi
  if ! ( set -C; cat "$SRC" > "$DST" ) 2>/dev/null; then
    echo "$PROG: could not write $DST" >&2
    exit 1
  fi
  chmod 755 "$DST" || exit 1
  echo "installed: $DST"
done
exit 0
